import 'pixi.js/unsafe-eval'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Application } from 'pixi.js'
import { Pause, Play, SkipForward, Volume2, VolumeX, X } from 'lucide-react'
import { CdsButton } from '../ui/CdsButton'
import { CHOICE_FADE_SEC, HOLD_SEC, STAGE_H, STAGE_W, StagePlayer } from '../stage/StagePlayer'
import { stageAt } from '../stage/stageState'
import { loadEpisodeFile } from '../episode/loadOrdered'
import { nextNodeId, playOrder, type StoryNode } from '../episode/types'
import { assetUrl, getBgm, getSfx } from '../assets/manifest'
import { StagePaceButtons, useStagePace } from './StagePaceButtons'

const BLACK_MS = 320

interface Loaded {
  id: string
  label: string
  ordered: StoryNode[]
}

// 连续放映：从某一集开始自动播到最后；点画面先打完当前句，否则下一句
export function Theater({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const [hostEl, setHostEl] = useState<HTMLDivElement | null>(null)
  const playerRef = useRef<StagePlayer | null>(null)
  const appRef = useRef<Application | null>(null)
  const [ready, setReady] = useState(false)

  const [epIndex, setEpIndex] = useState(0)
  const [ep, setEp] = useState<Loaded | null>(null)
  const [nodeIndex, setNodeIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [soundOn, setSoundOn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)
  const pace = useStagePace()

  const picks = useRef(new Map<string, number>())
  // 切集：先黑场，下一集第一个画面准备好再亮起来
  const [black, setBlack] = useState(false)
  const switching = useRef(false)
  const endSwitch = (): void => {
    switching.current = false
    setBlack(false)
  }

  const advance = (): void => {
    const cur = ep?.ordered[nodeIndex]
    if (!ep || !cur) return
    const to = nextNodeId(cur, picks.current)
    const at = to ? ep.ordered.findIndex((n) => n.id === to) : -1
    if (at >= 0) setNodeIndex(at)
    else nextEpisode()
  }
  const nextEpisode = (): void => {
    if (switching.current) return
    if (epIndex + 1 < ids.length) {
      switching.current = true
      setBlack(true)
      setTimeout(() => setEpIndex(epIndex + 1), BLACK_MS)
    } else {
      setPlaying(false)
      setFinished(true)
    }
  }

  const live = useRef({ playing, ep, nodeIndex, soundOn, advance, auto: pace.auto })
  live.current = { playing, ep, nodeIndex, soundOn, advance, auto: pace.auto }

  useEffect(() => {
    let alive = true
    setEp(null)
    setError(null)
    void loadEpisodeFile(ids[epIndex])
      .then((episode) => {
        if (!alive) return
        const { ordered } = playOrder(episode)
        // 官方导入的集号是官方段号，不当集数显示
        const label = [episode.episode && episode.episode < 1000 ? `第 ${episode.episode} 集` : null, episode.title].filter(Boolean).join(' · ')
        picks.current.clear()
        setEp({ id: ids[epIndex], label: label || ids[epIndex], ordered })
        setNodeIndex(0)
        if (!ordered.length) endSwitch()
      })
      .catch((e: Error) => {
        if (!alive) return
        setError(e.message)
        endSwitch()
      })
    return () => {
      alive = false
    }
  }, [ids, epIndex])

  useEffect(() => {
    let disposed = false
    const app = new Application()
    void app
      .init({ width: STAGE_W, height: STAGE_H, background: 0x000000, antialias: true, resolution: Math.min(window.devicePixelRatio, 2), autoDensity: true })
      .then(() => {
        if (disposed) {
          app.destroy(true, { children: true })
          return
        }
        app.canvas.style.width = '100%'
        app.canvas.style.height = '100%'
        app.canvas.style.display = 'block'
        appRef.current = app
        const player = new StagePlayer(app, { showMusicToast: false })
        player.onSound = (id) => {
          if (!live.current.soundOn || !live.current.playing) return
          const sfx = getSfx(id)
          if (sfx) void new Audio(assetUrl(sfx.path)).play().catch(() => undefined)
        }
        playerRef.current = player
        app.ticker.add((t) => {
          player.update(t.deltaMS / 1000)
          const { playing, auto, ep, nodeIndex, advance } = live.current
          const cur = ep?.ordered[nodeIndex]
          if (playing && auto && cur && cur.type !== 'choice' && player.shownNodeId === cur.id && player.idleSeconds >= HOLD_SEC[cur.type]) advance()
        })
        setReady(true)
      })
    return () => {
      disposed = true
      playerRef.current = null
      appRef.current = null
      if (app.renderer) app.destroy(true, { children: true })
    }
  }, [])

  useEffect(() => {
    const canvas = appRef.current?.canvas
    if (ready && hostEl && canvas && canvas.parentElement !== hostEl) hostEl.appendChild(canvas)
  }, [ready, hostEl])

  useEffect(() => {
    if (ready && playerRef.current) playerRef.current.speed = pace.fast ? 2 : 1
  }, [ready, pace.fast])

  const prevBg = useRef<string | null>(null)
  const state = useMemo(() => (ep ? stageAt(ep.ordered, ep.ordered[nodeIndex]?.id ?? null, picks.current) : null), [ep, nodeIndex])
  useEffect(() => {
    const p = playerRef.current
    const node = ep?.ordered[nodeIndex]
    if (!ready || !p || !node || !state) return
    void p.show(state, prevBg.current, node.id, nodeIndex > 0).finally(() => {
      if (switching.current && nodeIndex === 0) endSwitch()
    })
    prevBg.current = state.bg
  }, [ready, ep, nodeIndex, state])

  const bgmRef = useRef<{ id: string; audio: HTMLAudioElement } | null>(null)
  const bgmId = state?.bgm ?? null
  useEffect(() => {
    const cur = bgmRef.current
    const want = soundOn && playing ? bgmId : null
    if (cur && cur.id === want) return
    cur?.audio.pause()
    bgmRef.current = null
    const asset = want ? getBgm(want) : undefined
    if (!want || !asset) return
    const audio = new Audio(assetUrl(asset.path))
    audio.loop = true
    audio.volume = 0.6
    void audio.play().catch(() => undefined)
    bgmRef.current = { id: want, audio }
  }, [bgmId, soundOn, playing])
  useEffect(() => () => bgmRef.current?.audio.pause(), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      else if (e.key === ' ') {
        e.preventDefault()
        setPlaying((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const [boxEl, setBoxEl] = useState<HTMLDivElement | null>(null)
  const [fit, setFit] = useState({ width: 0, height: 0 })
  useEffect(() => {
    if (!boxEl) return
    const ro = new ResizeObserver(() => {
      const w = boxEl.clientWidth
      const h = boxEl.clientHeight
      const width = Math.min(w, (h * STAGE_W) / STAGE_H)
      setFit({ width, height: (width * STAGE_H) / STAGE_W })
    })
    ro.observe(boxEl)
    return () => ro.disconnect()
  }, [boxEl])

  const onStageClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    const p = playerRef.current
    const cur = ep?.ordered[nodeIndex]
    if (cur?.type === 'choice') {
      const r = e.currentTarget.getBoundingClientRect()
      const k = p?.optionAt(((e.clientX - r.left) / r.width) * STAGE_W, ((e.clientY - r.top) / r.height) * STAGE_H) ?? -1
      if (k < 0) return
      p?.pressOption(k)
      picks.current.set(cur.id, k)
      setTimeout(() => live.current.advance(), CHOICE_FADE_SEC * 1000)
      return
    }
    if (p?.isBusy()) p.finishNow()
    else advance()
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <div ref={setBoxEl} className="flex min-h-0 flex-1 items-center justify-center">
        <div className="relative" style={fit}>
          <div ref={setHostEl} onClick={onStageClick} className="absolute inset-0 cursor-pointer overflow-hidden" />
          <div className={`pointer-events-none absolute inset-0 bg-black transition-opacity duration-300 ${black ? 'opacity-100' : 'opacity-0'}`} />
          <StagePaceButtons pace={pace} scale={fit.height / STAGE_H} />
        </div>
        {(error || finished || !ep) && (
          <div className="pointer-events-none absolute text-sm text-white/70">
            {error ? `这一集读不了：${error}` : finished ? '放映结束' : '读取中…'}
          </div>
        )}
      </div>
      <div className="flex h-11 shrink-0 items-center gap-2 px-4 text-[12px] text-white/70">
        <span className="truncate">
          {ep?.label ?? ids[epIndex]}
          <span className="ml-2 font-mono text-white/40">
            {epIndex + 1}/{ids.length} 集 · {ep ? `${Math.min(nodeIndex + 1, ep.ordered.length)}/${ep.ordered.length}` : '–'}
          </span>
        </span>
        <div className="ml-auto flex items-center gap-1">
          <CdsButton size="xs" variant="ghost" className="!text-white/80 hover:!bg-white/10" icon={playing ? <Pause size={14} /> : <Play size={14} />} onClick={() => setPlaying(!playing)}>
            {playing ? '暂停' : '继续'}
          </CdsButton>
          <CdsButton size="xs" variant="ghost" className="!text-white/80 hover:!bg-white/10" icon={<SkipForward size={14} />} onClick={nextEpisode} disabled={epIndex + 1 >= ids.length}>
            下一集
          </CdsButton>
          <CdsButton
            size="xs"
            variant="ghost"
            className="!text-white/80 hover:!bg-white/10"
            icon={soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
            onClick={() => setSoundOn((v) => !v)}
            title={soundOn ? '声音：开（BGM 和音效）' : '声音：关'}
          />
          <CdsButton size="xs" variant="ghost" className="!text-white/80 hover:!bg-white/10" icon={<X size={14} />} onClick={onClose} title="退出放映（Esc）" />
        </div>
      </div>
    </div>
  )
}
