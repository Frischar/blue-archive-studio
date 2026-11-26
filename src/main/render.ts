import { BrowserWindow, ipcMain } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { randomUUID } from 'crypto'
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync, type WriteStream } from 'fs'
import { join } from 'path'
import { ASSETS_DIR, loadMainManifest, readAppConfig, renderResolution, renderSpeed } from './paths'
import { WORKSPACE_DIR } from './workspace'
import { RENDER_RESOLUTIONS, type RenderJobInfo } from '../shared/render'

// 逐帧渲染成 mp4：优先收界面硬件编码的 H.264，不支持时收 RGBA 用 x264 编，最后混音并输出 srt

const FPS = 60
const BGM_FADE_OUT = 0.8

export type RenderJob = RenderJobInfo

interface SubtitleCue {
  start: number
  end: number
  text: string
}
interface MusicCue {
  at: number
  bgm: string | null
  fade: number | null
}
interface SoundCue {
  at: number
  id: string
}
interface Timeline {
  fps: number
  frames: number
  seconds: number
  subtitles: SubtitleCue[]
  music: MusicCue[]
  sounds?: SoundCue[]
}

const jobs = new Map<string, RenderJob>()
const encoders = new Map<string, ChildProcessWithoutNullStreams>()
const chunkStreams = new Map<string, WriteStream>()
const encoderLogs = new Map<string, string>()

// Electron 从访达启动时 PATH 里没有 Homebrew，补上常见位置
export function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH
  const configured = readAppConfig().ffmpegPath
  if (configured && existsSync(configured)) return configured
  for (const p of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) if (existsSync(p)) return p
  return 'ffmpeg'
}

function broadcast(job: RenderJob): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('render:status', { ...job })
}

function update(job: RenderJob, patch: Partial<RenderJob>): void {
  Object.assign(job, patch)
  broadcast(job)
}

const renderDir = (episode: string): string => join(WORKSPACE_DIR, episode, 'render')

function run(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), args)
    let err = ''
    p.stderr.on('data', (d) => (err = (err + d).slice(-4000)))
    p.on('error', reject)
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg 退出码 ${code}：${err.split('\n').slice(-6).join('\n')}`))))
  })
}

const srtTime = (s: number): string => {
  const ms = Math.round(s * 1000)
  const pad = (n: number, w = 2): string => String(n).padStart(w, '0')
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`
}

function writeSrt(file: string, cues: SubtitleCue[]): void {
  const body = cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join('\n')
  writeFileSync(file, body, 'utf-8')
}

// 按时间轴把每段 BGM 剪好、淡入淡出、错开时间后混在一起，和画面合成
async function muxAudio(silentVideo: string, output: string, t: Timeline): Promise<void> {
  const m = loadMainManifest()
  const segments: { file: string; at: number; dur: number; fadeIn: number }[] = []
  t.music.forEach((cue, i) => {
    if (!cue.bgm) return
    const asset = m?.bgm.find((b) => b.id === cue.bgm) as { path?: string } | undefined
    if (!asset?.path) return
    const end = t.music[i + 1]?.at ?? t.seconds
    if (end <= cue.at) return
    segments.push({ file: join(ASSETS_DIR, asset.path), at: cue.at, dur: end - cue.at, fadeIn: cue.fade ?? 0 })
  })

  const sfxById = new Map((m?.sfx ?? []).map((x) => [x.id.toLowerCase(), x.path]))
  const sfxUses = new Map<string, number[]>()
  for (const c of t.sounds ?? []) {
    const path = sfxById.get(c.id.toLowerCase())
    if (!path || c.at >= t.seconds) continue
    const file = join(ASSETS_DIR, path)
    sfxUses.set(file, [...(sfxUses.get(file) ?? []), c.at])
  }

  if (segments.length === 0 && sfxUses.size === 0) {
    renameSync(silentVideo, output)
    return
  }

  const args = ['-y', '-i', silentVideo]
  for (const s of segments) args.push('-stream_loop', '-1', '-i', s.file)
  const chains = segments.map((s, i) => {
    const out = Math.max(0, s.dur - BGM_FADE_OUT)
    const fades = [s.fadeIn > 0 ? `afade=t=in:st=0:d=${s.fadeIn}` : null, `afade=t=out:st=${out.toFixed(3)}:d=${BGM_FADE_OUT}`].filter(Boolean)
    const delay = Math.round(s.at * 1000)
    return `[${i + 1}:a]atrim=0:${s.dur.toFixed(3)},asetpts=PTS-STARTPTS,${fades.join(',')},adelay=${delay}|${delay}[a${i}]`
  })
  const labels = segments.map((_, i) => `[a${i}]`)
  let input = segments.length + 1
  for (const [file, ats] of sfxUses) {
    args.push('-i', file)
    const split = ats.map((_, k) => `[s${input}_${k}]`).join('')
    chains.push(`[${input}:a]aformat=sample_rates=44100:channel_layouts=stereo,asplit=${ats.length}${split}`)
    ats.forEach((at, k) => {
      const delay = Math.round(at * 1000)
      chains.push(`[s${input}_${k}]adelay=${delay}|${delay}[e${input}_${k}]`)
      labels.push(`[e${input}_${k}]`)
    })
    input++
  }
  const mix = `${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=longest,alimiter=limit=0.95[aout]`
  args.push(
    '-filter_complex',
    [...chains, mix].join(';'),
    '-map',
    '0:v',
    '-map',
    '[aout]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-t',
    t.seconds.toFixed(3),
    '-movflags',
    '+faststart',
    output
  )
  await run(args)
  rmSync(silentVideo)
}

const silentPath = (episode: string): string => join(renderDir(episode), `${episode}.video.mp4`)
const h264Path = (episode: string): string => join(renderDir(episode), `${episode}.video.h264`)

function rawEncoder(job: RenderJob): ChildProcessWithoutNullStreams {
  const existing = encoders.get(job.id)
  if (existing) return existing
  const ff = spawn(ffmpegPath(), [
    '-y',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    `${job.width}x${job.height}`,
    '-r',
    String(FPS),
    '-i',
    'pipe:0',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    silentPath(job.episode)
  ])
  encoderLogs.set(job.id, '')
  ff.stdin.on('error', () => undefined)
  ff.stderr.on('data', (d) => encoderLogs.set(job.id, ((encoderLogs.get(job.id) ?? '') + d).slice(-4000)))
  ff.on('error', (e) => update(job, { state: 'failed', error: `ffmpeg 启动失败：${e.message}`, finishedAt: Date.now() }))
  encoders.set(job.id, ff)
  return ff
}

function closeChunks(id: string): Promise<void> {
  const ws = chunkStreams.get(id)
  chunkStreams.delete(id)
  if (!ws) return Promise.resolve()
  return new Promise((resolve, reject) => {
    ws.once('error', reject)
    ws.end(() => resolve())
  })
}

// 中止正在出帧的任务：状态先改掉，再收拾 ffmpeg 和半成品
const cleanups = new Set<Promise<void>>()

function abort(job: RenderJob, patch: Partial<RenderJob>): void {
  const done: Promise<void> = cleanUp(job, patch)
    .catch(() => undefined)
    .finally(() => cleanups.delete(done))
  cleanups.add(done)
}

async function cleanUp(job: RenderJob, patch: Partial<RenderJob>): Promise<void> {
  const ff = encoders.get(job.id)
  encoders.delete(job.id)
  update(job, { ...patch, finishedAt: Date.now() })
  const gone = ff && ff.exitCode === null ? new Promise((resolve) => ff.once('close', resolve)) : null
  ff?.stdin.end()
  ff?.kill()
  await closeChunks(job.id).catch(() => undefined)
  await gone
  rmSync(h264Path(job.episode), { force: true })
  rmSync(silentPath(job.episode), { force: true })
}

const runningJob = (): RenderJob | undefined => [...jobs.values()].find((j) => j.state === 'running')

// 窗口刷新、关闭或崩溃时，出帧的页面已经没了，任务不能留在「运行中」
export function interruptRender(): void {
  const job = runningJob()
  if (job) abort(job, { state: 'failed', error: '窗口刷新或关闭了，渲染已中断' })
}

// 退出前调用：有任务要收拾时返回等待用的 Promise
export function renderCleanup(): Promise<unknown> | null {
  interruptRender()
  return cleanups.size ? Promise.all(cleanups) : null
}

async function finalize(job: RenderJob, timeline: Timeline): Promise<void> {
  const dir = renderDir(job.episode)
  const output = join(dir, `${job.episode}.mp4`)
  const srt = join(dir, `${job.episode}.srt`)
  try {
    await muxAudio(silentPath(job.episode), output, timeline)
    writeSrt(srt, timeline.subtitles)
    update(job, { state: 'done', output, subtitles: srt, finishedAt: Date.now() })
  } catch (e) {
    update(job, { state: 'failed', error: (e as Error).message, finishedAt: Date.now() })
  }
}

export function startRender(episode: string): RenderJob {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) throw new Error('软件窗口没有打开，无法渲染')
  const running = [...jobs.values()].find((j) => j.state === 'running' || j.state === 'encoding')
  if (running) throw new Error(`已经有渲染在进行：${running.id}`)

  const id = randomUUID().slice(0, 8)
  mkdirSync(renderDir(episode), { recursive: true })
  const { width, height } = RENDER_RESOLUTIONS[renderResolution()]
  const speed = renderSpeed()
  const job: RenderJob = { id, episode, state: 'running', progress: 0, frames: 0, width, height, speed, startedAt: Date.now() }
  jobs.set(id, job)

  broadcast(job)
  win.webContents.send('render:run', id, episode, FPS, width, height, speed)
  return job
}

export const getRenderJob = (id: string): RenderJob | undefined => jobs.get(id)
export const latestRenderJob = (): RenderJob | undefined => [...jobs.values()].at(-1)

export function registerRenderIpc(): void {
  ipcMain.handle('render:start', (_e, episode: string) => startRender(episode))

  ipcMain.handle('render:frame', (_e, id: string, data: Uint8Array) => {
    const job = jobs.get(id)
    if (!job || job.state !== 'running') throw new Error('渲染任务已结束')
    const ff = rawEncoder(job)
    job.frames++
    return new Promise<void>((resolve) => {
      if (ff.stdin.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength))) resolve()
      else {
        const done = (): void => {
          ff.stdin.off('drain', done)
          ff.off('close', done)
          resolve()
        }
        ff.stdin.once('drain', done)
        ff.once('close', done)
      }
    })
  })

  ipcMain.on('render:chunk', (_e, id: string, data: Uint8Array) => {
    const job = jobs.get(id)
    if (!job || job.state !== 'running') return
    let ws = chunkStreams.get(id)
    if (!ws) {
      ws = createWriteStream(h264Path(job.episode))
      ws.on('error', (e) => update(job, { state: 'failed', error: `写入画面失败：${e.message}`, finishedAt: Date.now() }))
      chunkStreams.set(id, ws)
    }
    ws.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength))
    job.frames++
  })

  ipcMain.on('render:progress', (_e, id: string, progress: number) => {
    const job = jobs.get(id)
    if (job && job.state === 'running') update(job, { progress })
  })

  ipcMain.on('render:fail', (_e, id: string, message: string) => {
    const job = jobs.get(id)
    if (job?.state === 'running') abort(job, { state: 'failed', error: message })
  })

  ipcMain.handle('render:cancel', (e, id: string) => {
    const job = jobs.get(id)
    if (job?.state !== 'running') return
    e.sender.send('render:stop', id)
    abort(job, { state: 'canceled' })
  })

  ipcMain.on('render:finish', async (_e, id: string, timeline: Timeline) => {
    const job = jobs.get(id)
    if (!job || job.state !== 'running') return
    update(job, { state: 'encoding', progress: 1 })

    if (chunkStreams.has(id)) {
      try {
        await closeChunks(id)
        const raw = h264Path(job.episode)
        // 硬件编码器写进码流的时间信息不可靠，按帧序号重写时间戳；不改 time_base，新版 ffmpeg 封装时会忽略它
        const setts = `setts=ts=N/(${timeline.fps}*TB):duration=1/(${timeline.fps}*TB)`
        await run(['-y', '-f', 'h264', '-i', raw, '-c:v', 'copy', '-bsf:v', setts, '-an', silentPath(job.episode)])
        rmSync(raw, { force: true })
      } catch (e) {
        update(job, { state: 'failed', error: `封装画面失败：${(e as Error).message}`, finishedAt: Date.now() })
        return
      }
      await finalize(job, timeline)
      return
    }

    const ff = encoders.get(id)
    if (!ff) {
      update(job, { state: 'failed', error: '没有收到任何画面', finishedAt: Date.now() })
      return
    }
    ff.on('close', async (code) => {
      encoders.delete(id)
      if (code !== 0) {
        const log = (encoderLogs.get(id) ?? '').split('\n').slice(-6).join('\n')
        update(job, { state: 'failed', error: `画面编码失败（退出码 ${code}）：${log}`, finishedAt: Date.now() })
        return
      }
      await finalize(job, timeline)
    })
    ff.stdin.end()
  })
}
