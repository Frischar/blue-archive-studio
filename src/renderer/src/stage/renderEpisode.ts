import { Application, Rectangle } from 'pixi.js'
import { playRoute, stripNotes, type StoryNode } from '../episode/types'
import { castName } from '../episode/cast'
import { CHOICE_FADE_SEC, HOLD_SEC, STAGE_H, STAGE_W, StagePlayer } from './StagePlayer'
import { stageAt } from './stageState'

export interface SubtitleCue {
  start: number
  end: number
  text: string
}

export interface MusicCue {
  at: number
  bgm: string | null
  fade: number | null
}

export interface SoundCue {
  at: number
  id: string
}

export interface RenderTimeline {
  fps: number
  frames: number
  seconds: number
  subtitles: SubtitleCue[]
  music: MusicCue[]
  sounds: SoundCue[]
}

interface RenderOptions {
  fps: number
  width: number
  height: number
  speed: number
  onFrame: (pixels: Uint8Array) => Promise<void>
  onChunk?: (data: Uint8Array) => void
  onProgress?: (done: number, total: number) => void
  shouldStop?: () => boolean
}

const NODE_LIMIT_SEC = 120
// 导出时选项按下后停留的秒数

// 1080p 约等于原来 x264 CRF18 的观感，其他分辨率按像素数换算
const BITRATE_1080P = 16_000_000
const MAX_QUEUE = 6

// H.264 Level：每帧宏块数、每秒宏块数上限
const AVC_LEVELS = [
  { hex: '2a', fs: 8704, mbps: 522240 },
  { hex: '32', fs: 22080, mbps: 589824 },
  { hex: '33', fs: 36864, mbps: 983040 },
  { hex: '34', fs: 36864, mbps: 2073600 }
]

// 从够用的最低 Level 往上试，High 不行再试 Main
function avcCodecs(width: number, height: number, fps: number): string[] {
  const fs = Math.ceil(width / 16) * Math.ceil(height / 16)
  const levels = AVC_LEVELS.filter((l) => fs <= l.fs && fs * fps <= l.mbps).map((l) => l.hex)
  return [...levels.map((l) => `avc1.6400${l}`), ...levels.map((l) => `avc1.4d00${l}`)]
}

interface HwEncoder {
  encoder: VideoEncoder
  error: () => Error | null
}

async function openHwEncoder(fps: number, width: number, height: number, onChunk: (data: Uint8Array) => void): Promise<HwEncoder | null> {
  if (typeof VideoEncoder === 'undefined') return null
  const bitrate = Math.round((BITRATE_1080P * width * height) / (1920 * 1080))
  for (const codec of avcCodecs(width, height, fps)) {
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference'] as const) {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        framerate: fps,
        bitrate,
        bitrateMode: 'variable',
        hardwareAcceleration,
        latencyMode: 'quality',
        avc: { format: 'annexb' }
      }
      const support = await VideoEncoder.isConfigSupported(config).catch(() => null)
      if (!support?.supported) continue
      let failed: Error | null = null
      const encoder = new VideoEncoder({
        output: (chunk) => {
          const buf = new Uint8Array(chunk.byteLength)
          chunk.copyTo(buf)
          onChunk(buf)
        },
        error: (e) => {
          failed = e instanceof Error ? e : new Error(String(e))
        }
      })
      encoder.configure(config)
      console.info(`[render] 硬件编码 ${width}×${height} ${codec} / ${hardwareAcceleration}`)
      return { encoder, error: () => failed }
    }
  }
  return null
}

// 逐帧渲染：不上屏的舞台按 1/fps 固定步长推进，每个节点等素材加载好后推进到「放完 + 停留」
export async function renderEpisode(ordered: StoryNode[], opts: RenderOptions): Promise<RenderTimeline> {
  const dt = 1 / opts.fps
  const scale = opts.width / STAGE_W
  const app = new Application()
  // 让 VideoFrame 能直接从画布取帧
  await app.init({
    width: STAGE_W,
    height: STAGE_H,
    background: 0x000000,
    antialias: true,
    resolution: scale,
    autoStart: false,
    preserveDrawingBuffer: true
  })
  app.ticker.stop()
  const player = new StagePlayer(app, { showMusicToast: false })
  player.speed = opts.speed
  const frame = new Rectangle(0, 0, STAGE_W, STAGE_H)
  const canvas = app.canvas as HTMLCanvasElement
  const hw = opts.onChunk ? await openHwEncoder(opts.fps, opts.width, opts.height, opts.onChunk) : null
  const frameUs = 1_000_000 / opts.fps
  const keyEvery = opts.fps * 2

  const pushHw = async (enc: HwEncoder): Promise<void> => {
    const err = enc.error()
    if (err) throw new Error(`硬件编码失败：${err.message}`)
    const vf = new VideoFrame(canvas, { timestamp: Math.round(frames * frameUs), duration: Math.round(frameUs), alpha: 'discard' })
    enc.encoder.encode(vf, { keyFrame: frames % keyEvery === 0 })
    vf.close()
    while (enc.encoder.encodeQueueSize > MAX_QUEUE) {
      await new Promise<void>((resolve) => enc.encoder.addEventListener('dequeue', () => resolve(), { once: true }))
    }
  }
  const pushRaw = async (): Promise<void> => {
    const { pixels } = app.renderer.extract.pixels({ target: app.stage, frame, resolution: scale })
    await opts.onFrame(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength))
  }

  const subtitles: SubtitleCue[] = []
  const music: MusicCue[] = []
  const sounds: SoundCue[] = []
  let frames = 0
  player.onSound = (id) => sounds.push({ at: frames / opts.fps, id })
  let prevBg: string | null = null

  const step = async (): Promise<void> => {
    if (opts.shouldStop?.()) throw new Error('渲染已取消')
    player.update(dt)
    app.render()
    if (hw) await pushHw(hw)
    else await pushRaw()
    frames++
  }

  // 视频不能分叉：走每个选项的第一项，按钮亮一下再往下
  const route = playRoute(ordered)
  try {
    for (let i = 0; i < route.length; i++) {
      const node = route[i]
      const state = stageAt(ordered, node.id)
      await player.show(state, prevBg, node.id, i > 0)
      prevBg = state.bg

      const start = frames / opts.fps
      if (node.type === 'music') music.push({ at: start, bgm: node.bgm, fade: node.fade ?? null })

      let elapsed = 0
      while (player.isBusy() || player.idleSeconds < HOLD_SEC[node.type]) {
        await step()
        elapsed += dt
        if (elapsed > NODE_LIMIT_SEC) throw new Error(`节点 ${node.id} 渲染超过 ${NODE_LIMIT_SEC} 秒，已停止`)
      }
      if (node.type === 'choice') {
        player.pressOption(0)
        for (let k = 0; k < CHOICE_FADE_SEC * opts.fps; k++) await step()
      }

      const line = node.type === 'message' ? stripNotes(node.text) : ''
      if (node.type === 'message' && line.trim()) {
        const shown = node.name ?? (node.speaker ? castName(node.speaker) : null)
        const who = shown ? `${shown}：` : ''
        subtitles.push({ start, end: frames / opts.fps, text: who + line })
      }
      opts.onProgress?.(i + 1, route.length)
    }
    if (hw) {
      await hw.encoder.flush()
      const err = hw.error()
      if (err) throw new Error(`硬件编码失败：${err.message}`)
    }
  } finally {
    if (hw && hw.encoder.state !== 'closed') hw.encoder.close()
    app.destroy(true, { children: true })
  }

  return { fps: opts.fps, frames, seconds: frames / opts.fps, subtitles, music, sounds }
}

// 不上屏地画出某一句放完时的样子，截成 PNG（MCP 预览没打开的集时用）
export async function snapshotNode(ordered: StoryNode[], nodeId: string): Promise<string> {
  const app = new Application()
  await app.init({ width: STAGE_W, height: STAGE_H, background: 0x000000, antialias: true, resolution: 1, autoStart: false })
  app.ticker.stop()
  try {
    const player = new StagePlayer(app, { showMusicToast: false })
    const i = ordered.findIndex((n) => n.id === nodeId)
    const prev = i > 0 ? stageAt(ordered, ordered[i - 1].id).bg : null
    await player.show(stageAt(ordered, nodeId), prev, nodeId)
    player.finishNow()
    player.update(1 / 60)
    app.render()
    return await app.renderer.extract.base64({ target: app.stage, frame: new Rectangle(0, 0, STAGE_W, STAGE_H), resolution: 1, format: 'png' })
  } finally {
    app.destroy(true, { children: true })
  }
}
