import 'pixi.js/unsafe-eval'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Application, Rectangle } from 'pixi.js'
import { ChevronLeft, ChevronRight, Circle, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { CdsButton } from '../ui/CdsButton'
import { DockCard } from '../components/Dock'
import { usePlayOrder, useWorkbench, useWorkbenchDispatch } from '../episode/store'
import { CHOICE_FADE_SEC, HOLD_SEC, SLOT_X, STAGE_H, STAGE_W, StagePlayer } from '../stage/StagePlayer'
import { FONT } from '../stage/fonts'
import { stageAt } from '../stage/stageState'
import { EPISODE_ID } from '../episode/useWorkspaceSync'
import { renderEpisode, snapshotNode } from '../stage/renderEpisode'
import { loadOrdered } from '../episode/loadOrdered'
import { ASSET_MIME, readAssetDrag, useApplyAsset } from '../episode/useApplyAsset'
import { lineForEdit, parseLine } from '../episode/lineEdit'
import { castName } from '../episode/cast'
import { nextNodeId, picksOf, routeTo, type MessageNode, type StoryNode } from '../episode/types'
import { StageMenu, type MenuItem } from '../components/StageMenu'
import { StagePaceButtons, useStagePace } from '../components/StagePaceButtons'
import { emoticonName } from '../assets/labels'

const MOTION_CN: Record<string, string> = {
  greeting: '鞠躬',
  jump: '跳一下',
  hophop: '开心连跳',
  shake: '摇头（慌张、拒绝）',
  shake2: '小幅摇晃',
  stiff: '吓一跳',
  closeup: '凑近',
  falldownL: '向左倒下',
  falldownR: '向右倒下',
  black: '黑剪影',
  sig: '神秘剪影',
  normal: '恢复正常'
}

const STAGE_EMOTES = ['Emoticon_Dot', 'Emoticon_Exclaim', 'Emoticon_Question', 'Emoticon_Surprise', 'Emoticon_Sweat', 'Emoticon_Angry', 'Emoticon_Upset', 'Emoticon_Heart', 'Emoticon_Music', 'Emoticon_Twinkle', 'Emoticon_Shy', 'Emoticon_Sad', 'Emoticon_Tear', 'Emoticon_Sigh', 'Emoticon_Think', 'Emoticon_Idea', 'Emoticon_Chat', 'Emoticon_Respond', 'Emoticon_Steam', 'Emoticon_Zzz']
import { assetUrl, getBgm, getCharacter, getExpressionMood, getExpressionUses, getSfx } from '../assets/manifest'
import type { RenderJobInfo } from '../../../shared/render'


// 中下：舞台 + 播放控制
export function StagePanel() {
  const { selectedNodeId, comments } = useWorkbench()
  const dispatch = useWorkbenchDispatch()
  const applyAsset = useApplyAsset()
  const { ordered } = usePlayOrder()
  const [playing, setPlaying] = useState(false)
  const [soundOn, setSoundOn] = useState(false)
  const pace = useStagePace()

  const [hostEl, setHostEl] = useState<HTMLDivElement | null>(null)
  const [boxEl, setBoxEl] = useState<HTMLDivElement | null>(null)
  const appRef = useRef<Application | null>(null)
  const playerRef = useRef<StagePlayer | null>(null)
  const [ready, setReady] = useState(false)

  const index = ordered.findIndex((n) => n.id === selectedNodeId)
  const current = index >= 0 ? ordered[index] : null
  // 这次预览走的分支：点到哪条分支就记哪条，汇合之后的舞台状态才对得上
  const picks = useRef(new Map<string, number>())
  const route = useMemo(() => {
    const r = routeTo(ordered, selectedNodeId, picks.current)
    for (const [id, k] of picksOf(r)) picks.current.set(id, k)
    return r
  }, [ordered, selectedNodeId])
  const state = useMemo(() => stageAt(ordered, selectedNodeId, picks.current), [ordered, selectedNodeId, route])
  const prevId = route[route.length - 2]?.id ?? null

  const goTo = useCallback(
    (i: number) => {
      const n = ordered[i]
      if (n) dispatch({ type: 'select', nodeId: n.id })
    },
    [ordered, dispatch]
  )
  const nextId = current ? nextNodeId(current, picks.current) : null
  const next = useCallback((): boolean => {
    if (!nextId) return false
    dispatch({ type: 'select', nodeId: nextId })
    return true
  }, [nextId, dispatch])
  const prev = useCallback(() => {
    if (prevId) dispatch({ type: 'select', nodeId: prevId })
  }, [prevId, dispatch])

  const live = useRef({ playing, current, next, ordered, soundOn, auto: pace.auto })
  live.current = { playing, current, next, ordered, soundOn, auto: pace.auto }

  useEffect(() => {
    let disposed = false
    const app = new Application()
    void app
      .init({
        width: STAGE_W,
        height: STAGE_H,
        background: 0x000000,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio, 2),
        autoDensity: true
      })
      .then(() => {
        if (disposed) {
          app.destroy(true, { children: true })
          return
        }
        app.canvas.style.width = '100%'
        app.canvas.style.height = '100%'
        app.canvas.style.display = 'block'
        appRef.current = app
        const player = new StagePlayer(app)
        player.onSound = (id) => {
          if (!live.current.soundOn) return
          const sfx = getSfx(id)
          if (sfx) void new Audio(assetUrl(sfx.path)).play().catch(() => undefined)
        }
        playerRef.current = player
        app.ticker.add((t) => {
          player.update(t.deltaMS / 1000)
          const { playing, auto, current, next } = live.current
          if (playing && auto && current && current.type !== 'choice' && player.shownNodeId === current.id && player.idleSeconds >= HOLD_SEC[current.type]) {
            if (!next()) setPlaying(false)
          }
        })
        setReady(true)
      })
    return () => {
      disposed = true
      playerRef.current = null
      appRef.current = null
      setReady(false)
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
  const prevNode = useRef<string | null>(null)
  useEffect(() => {
    if (!ready || !playerRef.current) return
    const continuing = prevId !== null && prevId === prevNode.current
    void playerRef.current.show(state, prevBg.current, selectedNodeId, continuing)
    prevBg.current = state.bg
    prevNode.current = selectedNodeId
  }, [state, ready, selectedNodeId])

  const [fit, setFit] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = boxEl
    if (!el) return
    const ro = new ResizeObserver(() => {
      const pad = 24
      const w = el.clientWidth - pad
      const h = el.clientHeight - pad
      const width = Math.max(0, Math.min(w, (h * STAGE_W) / STAGE_H))
      setFit({ width, height: (width * STAGE_H) / STAGE_W })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [boxEl])

  // MCP 的 episode_preview：跳到节点，等画面和台词显示完，截一张 1280×720
  useEffect(() => {
    const mcp = window.electronAPI?.mcp
    if (!mcp) return
    return mcp.onPreviewRequest(async (reqId, episode, nodeId) => {
      const reply = mcp.sendPreviewResult
      if (episode !== EPISODE_ID) {
        try {
          const ordered = await loadOrdered(episode)
          if (!ordered.some((n) => n.id === nodeId)) return reply(reqId, { ok: false, error: `节点 ${nodeId} 不在 ${episode} 的播放主线上` })
          return reply(reqId, { ok: true, dataUrl: await snapshotNode(ordered, nodeId) })
        } catch (e) {
          return reply(reqId, { ok: false, error: (e as Error).message })
        }
      }
      if (!live.current.ordered.some((n) => n.id === nodeId))
        return reply(reqId, { ok: false, error: `节点 ${nodeId} 不在播放主线上（或不存在），无法预览` })
      setPlaying(false)
      dispatch({ type: 'select', nodeId })
      const t0 = performance.now()
      while (performance.now() - t0 < 10000) {
        const p = playerRef.current
        if (p && p.shownNodeId === nodeId && !p.isLoading) break
        await new Promise((r) => setTimeout(r, 50))
      }
      const p = playerRef.current
      const app = appRef.current
      if (!p || !app || p.shownNodeId !== nodeId) return reply(reqId, { ok: false, error: '舞台没能在 10 秒内显示这个节点' })
      p.finishNow()
      p.update(1 / 60)
      app.render()
      const dataUrl = await app.renderer.extract.base64({
        target: app.stage,
        frame: new Rectangle(0, 0, STAGE_W, STAGE_H),
        resolution: 1,
        format: 'png'
      })
      reply(reqId, { ok: true, dataUrl })
    })
  }, [dispatch])

  // —— 逐帧渲染：主进程（录制按钮或 MCP）发起，这里用不上屏的舞台出帧 ——
  const [renderJob, setRenderJob] = useState<RenderJobInfo | null>(null)
  const rendering = renderJob?.state === 'running' || renderJob?.state === 'encoding'
  useEffect(() => {
    const api = window.electronAPI?.render
    if (!api) return
    const offStatus = api.onStatus(setRenderJob)
    const stopped = new Set<string>()
    const offStop = api.onStop((id) => stopped.add(id))
    const offRun = api.onRun(async (id, episode, fps, width, height, speed) => {
      setPlaying(false)
      try {
        const ordered = episode === EPISODE_ID ? live.current.ordered : await loadOrdered(episode)
        const timeline = await renderEpisode(ordered, {
          fps,
          width,
          height,
          speed,
          onFrame: (pixels) => api.frame(id, pixels),
          onChunk: (data) => api.chunk(id, data),
          onProgress: (done, total) => api.progress(id, done / total),
          shouldStop: () => stopped.has(id)
        })
        api.finish(id, timeline)
      } catch (e) {
        api.fail(id, (e as Error).message)
      }
    })
    return () => {
      offStatus()
      offStop()
      offRun()
    }
  }, [])
  const startRender = (): void => {
    window.electronAPI?.render.start(EPISODE_ID).catch((e: Error) => window.alert(e.message))
  }
  const renderLabel =
    renderJob?.state === 'running'
      ? `渲染 ${Math.round(renderJob.progress * 100)}%`
      : renderJob?.state === 'encoding'
        ? '合成中…'
        : renderJob?.state === 'done'
          ? '已输出'
          : renderJob?.state === 'failed'
            ? '渲染失败'
            : '录制'

  const bgmRef = useRef<{ id: string; audio: HTMLAudioElement } | null>(null)
  const bgmId = state.bgm
  useEffect(() => {
    const cur = bgmRef.current
    const want = soundOn ? bgmId : null
    if (cur && cur.id === want) return
    cur?.audio.pause()
    bgmRef.current = null
    const asset = want ? getBgm(want) : undefined
    if (!want || !asset) return
    const audio = new Audio(assetUrl(asset.path))
    audio.loop = true
    audio.volume = 0.5
    void audio.play().catch(() => undefined)
    bgmRef.current = { id: want, audio }
  }, [bgmId, soundOn])
  useEffect(() => () => bgmRef.current?.audio.pause(), [])

  // —— 暂停时在舞台上直接编辑：点对话框改台词，点角色换说话人 ——
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [editTip, setEditTip] = useState<string | null>(null)
  const editNext = useRef(false)
  const closing = useRef(false)
  const message = current?.type === 'message' ? current : null
  const openEditor = useCallback((): void => {
    if (!message) return
    setPlaying(false)
    setDraft(lineForEdit(message.text, comments[message.id]))
    closing.current = false
    setEditing(true)
  }, [message, comments])
  useEffect(() => {
    if (editNext.current && message) {
      editNext.current = false
      openEditor()
    } else setEditing(false)
  }, [selectedNodeId])
  useEffect(() => {
    playerRef.current?.setTextHidden(editing)
  }, [editing])
  useEffect(() => {
    if (!editTip) return
    const t = setTimeout(() => setEditTip(null), 2200)
    return () => clearTimeout(t)
  }, [editTip])

  const commitEdit = (andNext: boolean): void => {
    if (closing.current) return
    closing.current = true
    setEditing(false)
    if (!message) return
    const line = parseLine(draft)
    if (line.speaker !== undefined && line.speaker !== message.speaker) {
      if (line.speaker) applyAsset({ kind: 'character', id: line.speaker }, { target: message.id })
      else dispatch({ type: 'node/update', nodeId: message.id, patch: { speaker: null, expression: null } })
    }
    if (line.text !== message.text) dispatch({ type: 'node/update', nodeId: message.id, patch: { text: line.text } })
    if ((line.note ?? '') !== (comments[message.id] ?? '')) dispatch({ type: 'comment/set', nodeId: message.id, text: line.note ?? '' })
    if (andNext) {
      editNext.current = true
      dispatch({ type: 'node/insert', kind: 'message', after: message.id })
    }
  }

  const actorAt = (clientX: number, el: HTMLElement): { id: string; slot: number } | null => {
    const r = el.getBoundingClientRect()
    const x = ((clientX - r.left) / r.width) * STAGE_W
    const near = [...state.slots].map(([slot, id]) => ({ id, slot, d: Math.abs(SLOT_X[slot] - x) })).sort((a, b) => a.d - b.d)[0]
    return near && near.d < 120 ? { id: near.id, slot: near.slot } : null
  }
  const slotAt = (clientX: number, el: HTMLElement): number => {
    const r = el.getBoundingClientRect()
    return Math.min(5, Math.max(1, Math.round(((clientX - r.left) / r.width) * 5 + 0.5)))
  }

  const outside = (x: number, y: number, r: DOMRect): boolean => x < r.left || x > r.right || y > r.bottom

  const exitByDrag = (id: string): string => {
    if (!message) return ''
    const at = ordered.findIndex((n) => n.id === message.id)
    let target: StoryNode | undefined = message
    if (message.speaker === id) {
      target = ordered.slice(at + 1).find((n) => n.type === 'message')
      if (!target || target.type !== 'message') return `这句是${castName(id)}在说，后面没有台词了，没法退场`
    }
    if (target.type !== 'message') return ''
    const tAt = ordered.findIndex((n) => n.id === target!.id)
    const before = tAt > 0 ? stageAt(ordered, ordered[tAt - 1].id).slots : new Map<number, string>()
    const enter = (target.enter ?? []).filter((x) => !x.startsWith(`${id}@`))
    const exit = [...new Set([...(target.exit ?? []), ...([...before.values()].includes(id) ? [id] : [])])]
    dispatch({ type: 'node/update', nodeId: target.id, patch: { enter, exit } })
    return target === message ? `${castName(id)} 退场` : `${castName(id)} 说完这句后退场`
  }

  const drag = useRef<{ id: string; from: number; x0: number; moved: boolean } | null>(null)
  const [dropSlot, setDropSlot] = useState<number | null>(null)
  const suppressClick = useRef(false)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (playing || !message || editing) return
    const r = e.currentTarget.getBoundingClientRect()
    if ((e.clientY - r.top) / r.height > 0.72) return
    const hit = actorAt(e.clientX, e.currentTarget)
    if (!hit) return
    drag.current = { id: hit.id, from: hit.slot, x0: e.clientX, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.abs(e.clientX - d.x0) < 8) return
    d.moved = true
    const r = e.currentTarget.getBoundingClientRect()
    playerRef.current?.dragPreview(d.id, ((e.clientX - r.left) / r.width) * STAGE_W)
    setDropSlot(outside(e.clientX, e.clientY, r) ? -1 : slotAt(e.clientX, e.currentTarget))
  }
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    drag.current = null
    setDropSlot(null)
    playerRef.current?.dragPreview(null)
    if (!d?.moved || !message) return
    suppressClick.current = true
    if (outside(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())) {
      setEditTip(exitByDrag(d.id))
      return
    }
    setEditTip(moveTo(d.id, d.from, slotAt(e.clientX, e.currentTarget)))
  }

  const moveTo = (id: string, from: number, to: number): string => {
    if (!message || to === from) return ''
    const other = state.slots.get(to)
    const keep = (message.enter ?? []).filter((x) => !x.startsWith(`${id}@`) && !(other && x.startsWith(`${other}@`)))
    const enter = [...keep, `${id}@${to}`, ...(other ? [`${other}@${from}`] : [])]
    dispatch({ type: 'node/update', nodeId: message.id, patch: { enter } })
    return other ? `${castName(id)} 和 ${castName(other)} 换了位置` : `${castName(id)} 站到 ${to} 号位`
  }

  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MenuItem[] } | null>(null)
  const patchLine = (patch: Partial<MessageNode>): void => {
    if (message) dispatch({ type: 'node/update', nodeId: message.id, patch })
  }
  const actorMenu = (id: string, slot: number): MenuItem[] => {
    if (!message) return []
    const isSpeaker = message.speaker === id
    const exprs = (getCharacter(id)?.animations ?? [])
      .filter((a) => !/^(Idle_|Eye_)/i.test(a))
      .sort((a, b) => getExpressionUses(id, b) - getExpressionUses(id, a) || a.localeCompare(b))
    const setFace = (face: string | null): void => {
      if (isSpeaker) patchLine({ expression: face })
      else {
        const faces = { ...(message.faces ?? {}) }
        if (face) faces[id] = face
        else delete faces[id]
        patchLine({ faces: Object.keys(faces).length ? faces : undefined })
      }
    }
    const setAct = (motion: string | null): void => {
      const act = { ...(message.act ?? {}) }
      if (motion) act[id] = motion
      else delete act[id]
      patchLine({ act: Object.keys(act).length ? act : undefined })
    }
    const setEmote = (emo: string | null): void => {
      if (isSpeaker) patchLine({ emoticon: emo })
      else {
        const emotes = { ...(message.emotes ?? {}) }
        if (emo) emotes[id] = emo
        else delete emotes[id]
        patchLine({ emotes: Object.keys(emotes).length ? emotes : undefined })
      }
    }
    const curFace = isSpeaker ? message.expression : message.faces?.[id]
    const curAct = message.act?.[id]
    return [
      { label: isSpeaker ? '正在说这句' : '让他说这句', disabled: isSpeaker, onClick: () => setEditTip(applyAsset({ kind: 'character', id }, { target: message.id })) },
      {
        label: '表情',
        hint: curFace ? `${curFace}${getExpressionMood(id, curFace) ? ` ${getExpressionMood(id, curFace)}` : ''}` : '默认',
        grid: true,
        children: [{ label: '默认', onClick: () => setFace(null) }, ...exprs.map((x) => ({ label: x, hint: getExpressionMood(id, x) ?? undefined, onClick: () => setFace(x) }))]
      },
      {
        label: '动作',
        hint: curAct ? MOTION_CN[String(curAct)] ?? String(curAct) : '无',
        children: [{ label: '无', onClick: () => setAct(null) }, ...Object.entries(MOTION_CN).map(([k, v]) => ({ label: v, onClick: () => setAct(k) }))]
      },
      {
        label: '气泡',
        hint: (isSpeaker ? message.emoticon : message.emotes?.[id]) ? emoticonName((isSpeaker ? message.emoticon : message.emotes?.[id])!) : '无',
        children: [{ label: '无', onClick: () => setEmote(null) }, ...STAGE_EMOTES.map((x) => ({ label: emoticonName(x), onClick: () => setEmote(x) }))]
      },
      {
        label: '换位置',
        hint: `${slot} 号位`,
        grid: true,
        children: [1, 2, 3, 4, 5].map((n) => ({ label: `${n}`, disabled: n === slot, onClick: () => setEditTip(moveTo(id, slot, n)) }))
      },
      { label: isSpeaker ? '说完这句退场' : '退场', danger: true, onClick: () => setEditTip(exitByDrag(id)) }
    ]
  }
  const lineMenu = (): MenuItem[] => {
    if (!message) return []
    return [
      { label: '改台词', hint: '点对话框', onClick: openEditor },
      { label: '改成旁白', disabled: !message.speaker, onClick: () => patchLine({ speaker: null, expression: null, emoticon: null }) },
      { label: '在后面加一句', onClick: () => dispatch({ type: 'node/insert', kind: 'message', after: message.id }) },
      { label: '复制这一句', onClick: () => dispatch({ type: 'node/duplicate', nodeId: message.id }) },
      { label: '删掉这一句', danger: true, onClick: () => dispatch({ type: 'node/delete', nodeId: message.id }) }
    ]
  }
  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>): void => {
    e.preventDefault()
    if (!message) return
    setPlaying(false)
    const r = e.currentTarget.getBoundingClientRect()
    const onDialog = (e.clientY - r.top) / r.height > 0.72 || message.mode === 'center'
    const hit = onDialog ? null : actorAt(e.clientX, e.currentTarget)
    if (hit) setMenu({ x: e.clientX, y: e.clientY, title: `${castName(hit.id)} · ${hit.slot} 号位`, items: actorMenu(hit.id, hit.slot) })
    else setMenu({ x: e.clientX, y: e.clientY, title: message.speaker ? `${castName(message.speaker)}的台词` : '旁白', items: lineMenu() })
  }

  const onStageClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    const p = playerRef.current
    if (current?.type === 'choice') {
      const r = e.currentTarget.getBoundingClientRect()
      const k = p?.optionAt(((e.clientX - r.left) / r.width) * STAGE_W, ((e.clientY - r.top) / r.height) * STAGE_H) ?? -1
      if (k < 0) return
      p?.pressOption(k)
      picks.current.set(current.id, k)
      const to = nextNodeId(current, picks.current)
      setTimeout(() => (to ? dispatch({ type: 'select', nodeId: to }) : setPlaying(false)), CHOICE_FADE_SEC * 1000)
      return
    }
    if (!playing && message) {
      const r = e.currentTarget.getBoundingClientRect()
      const fy = (e.clientY - r.top) / r.height
      if (fy > 0.72 || message.mode === 'center') return openEditor()
      if (actorAt(e.clientX, e.currentTarget)) return
    }
    if (p?.isBusy()) p.finishNow()
    else next()
  }

  const togglePlay = (): void => {
    if (!playing && (index < 0 || !nextId)) goTo(0)
    setPlaying(!playing)
  }

  return (
    <DockCard
      id="stage"
      order={2}
      axis="vertical"
      defaultSize={58}
      minSize={20}
      title="预览"
      extra={
        <>
          <span className="mr-2 font-mono text-[11px] text-[var(--cds-text-muted)]">
            {index >= 0 ? `${index + 1} / ${ordered.length}` : `– / ${ordered.length}`}
          </span>
          <CdsButton size="xs" variant="ghost" icon={<ChevronLeft size={14} />} onClick={prev} disabled={!prevId} title="上一句" />
          <CdsButton size="xs" variant="ghost" icon={playing ? <Pause size={14} /> : <Play size={14} />} onClick={togglePlay}>
            {playing ? '暂停' : '播放'}
          </CdsButton>
          <CdsButton
            size="xs"
            variant="ghost"
            icon={<ChevronRight size={14} />}
            onClick={() => next()}
            disabled={!nextId}
            title="下一句"
          />
          <CdsButton
            size="xs"
            variant="ghost"
            icon={soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
            onClick={() => setSoundOn((v) => !v)}
            title={soundOn ? '预览出声：开（BGM、音效、气泡声）' : '预览出声：关'}
          />
          <CdsButton
            size="xs"
            variant="ghost"
            icon={<Circle size={12} className={rendering ? 'fill-[var(--cds-clay)] text-[var(--cds-clay)]' : ''} />}
            onClick={startRender}
            disabled={rendering || !window.electronAPI}
            title={renderJob?.output ? `上次输出：${renderJob.output}` : '逐帧渲染成 mp4'}
          >
            {renderLabel}
          </CdsButton>
          {renderJob?.state === 'running' && (
            <CdsButton size="xs" variant="ghost" onClick={() => void window.electronAPI?.render.cancel(renderJob.id)}>
              取消
            </CdsButton>
          )}
        </>
      }
    >
      <div ref={setBoxEl} className="flex h-full items-center justify-center bg-[var(--cds-surface-0)] p-3">
        <div className="relative" style={fit}>
        <div
          ref={setHostEl}
          onClick={onStageClick}
          onPointerDown={onPointerDown}
          onContextMenu={onContextMenu}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(ASSET_MIME)) {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
            }
          }}
          onDrop={(e) => {
            const asset = readAssetDrag(e)
            if (!asset) return
            e.preventDefault()
            const r = e.currentTarget.getBoundingClientRect()
            const slot = Math.min(5, Math.max(1, Math.round(((e.clientX - r.left) / r.width) * 5 + 0.5)))
            applyAsset(asset, asset.kind === 'character' ? { slot } : {})
          }}
          className="absolute inset-0 cursor-pointer overflow-hidden rounded-md bg-black"
        />
        {!editing && <StagePaceButtons pace={pace} scale={fit.height / STAGE_H} />}
        {menu && <StageMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(null)} />}
        {dropSlot === -1 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-md bg-black/30">
            <span className="rounded bg-[var(--cds-clay)] px-2 py-1 text-[12px] text-white">松手让他退场</span>
          </div>
        )}
        {dropSlot !== null && dropSlot > 0 && (
          <div
            className="pointer-events-none absolute bottom-[28%] top-[4%] rounded-md border-2 border-dashed border-[var(--cds-clay)] bg-[var(--cds-clay)]/10"
            style={{ left: `${((SLOT_X[dropSlot] - 100) / STAGE_W) * 100}%`, width: `${(200 / STAGE_W) * 100}%` }}
          >
            <span className="absolute left-1/2 top-1 -translate-x-1/2 rounded bg-[var(--cds-clay)] px-1.5 text-[11px] text-white">{dropSlot} 号位</span>
          </div>
        )}
        {editing && message && (
          <textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => commitEdit(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                closing.current = true
                setEditing(false)
              }
              else if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                commitEdit(e.metaKey || e.ctrlKey)
              }
            }}
            placeholder="写台词…「芹香：」换说话人，~~ ~~ 之间写对 AI 的想法"
            className="absolute resize-none overflow-hidden bg-transparent p-0 text-white caret-[var(--cds-clay)] outline-none placeholder:text-white/35"
            style={{
              left: `${(100 * 117) / STAGE_W}%`,
              right: `${(100 * 113) / STAGE_W}%`,
              top: message.mode === 'center' ? '38%' : `${(100 * 604) / STAGE_H}%`,
              bottom: message.mode === 'center' ? '38%' : `${(100 * 8) / STAGE_H}%`,
              fontFamily: FONT,
              fontSize: (fit.height * 27) / STAGE_H,
              lineHeight: `${(fit.height * 42) / STAGE_H}px`,
              textAlign: message.mode === 'center' ? 'center' : 'left',
              textShadow: '0 1px 3px rgba(0,0,0,0.6)'
            }}
          />
        )}
        {editing && (
          <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/60 px-2 py-1 text-[11px] text-white/80">
            Enter 保存 · ⌘Enter 保存并写下一句 · Shift+Enter 换行 · Esc 取消
          </div>
        )}
        {!editing && !playing && message && (
          <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/50 px-2 py-1 text-[11px] text-white/70">
            {editTip ?? '点对话框改台词 · 右键角色或对话框有更多操作 · 拖角色换位置，拖出画面退场'}
          </div>
        )}
        </div>
      </div>
    </DockCard>
  )
}
