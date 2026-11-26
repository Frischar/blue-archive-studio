import { parseEnter, parseExit, routeTo, stripNotes, type ChoiceNode, type MessageNode, type MoveStyle, type Picks, type StoryNode, type VideoNode } from '../episode/types'
import type { Effect, ToneMode } from '../../../shared/effects'

// 播到某个节点时舞台上应有的样子。预览和渲染都从这里取状态，保证所见即所得
export interface StageState {
  bg: string | null
  transition: 'fade' | 'cut' | null
  transitionSec: number
  bgm: string | null
  slots: Map<number, string>
  faces: Map<string, string>
  // 剪影状态：black = 全黑剪影，sig = 带光的神秘剪影；切回 normal 或换场才恢复
  shapes: Map<string, 'black' | 'sig'>
  message: MessageNode | null
  center: { text: string; at: [number, number] | null }[]
  video: VideoNode | null
  choice: ChoiceNode | null
  changed: StoryNode['type'] | null
  tone: ToneMode
  effects: Effect[]
  entering: Map<string, { slot: number; style: MoveStyle }>
  leaving: { id: string; slot: number; style: MoveStyle }[]
  acts: Map<string, string[]>
  closeups: Set<string>
  emotes: Map<string, string>
  sound: string | null
  bgfx: string | null
  camera: { x: number; y: number; zoom: number }
  cameraSec: number | null
}

const FULL_VIEW = { x: 0, y: 0, zoom: 1 }

export const EMPTY_STAGE: StageState = {
  bg: null,
  transition: null,
  transitionSec: 0.5,
  bgm: null,
  slots: new Map(),
  faces: new Map(),
  shapes: new Map(),
  message: null,
  center: [],
  video: null,
  choice: null,
  changed: null,
  tone: 'normal',
  effects: [],
  entering: new Map(),
  leaving: [],
  acts: new Map(),
  closeups: new Set(),
  emotes: new Map(),
  sound: null,
  bgfx: null,
  camera: { x: 0, y: 0, zoom: 1 },
  cameraSec: null
}

export function stageAt(ordered: StoryNode[], nodeId: string | null, picks?: Picks): StageState {
  const route = routeTo(ordered, nodeId, picks)
  if (!route.length) return EMPTY_STAGE

  let bg: string | null = null
  let transition: StageState['transition'] = null
  let transitionSec = 0.5
  let bgm: string | null = null
  let tone: ToneMode = 'normal'
  const slots = new Map<number, string>()
  const faces = new Map<string, string>()
  const shapes = new Map<string, 'black' | 'sig'>()
  const closeups = new Set<string>()
  let center: StageState['center'] = []
  let entering = new Map<string, { slot: number; style: MoveStyle }>()
  let leaving: StageState['leaving'] = []
  let camera = FULL_VIEW
  let cameraSec: number | null = null

  for (const n of route) {
    entering = new Map()
    leaving = []
    cameraSec = null
    for (const fx of n.fx ?? []) if (fx.type === 'tone') tone = fx.mode
    if (n.type === 'view') camera = FULL_VIEW
    // 同一节点里有几条镜头：停在最后一条，移动时长取最长的（官方常在移动后再补一条同位置的瞬切）
    for (const fx of n.fx ?? [])
      if (fx.type === 'camera') {
        camera = { x: fx.x ?? 0, y: fx.y ?? 0, zoom: fx.zoom ?? 1 }
        cameraSec = Math.max(cameraSec ?? 0, fx.duration ?? 0)
      }
    if (n.type === 'view') {
      bg = n.bg
      transition = n.transition ?? null
      transitionSec = n.transitionSec ?? 0.5
      slots.clear()
      shapes.clear()
      closeups.clear()
      center = []
    } else if (n.type === 'music') {
      bgm = n.bgm
    } else if (n.type === 'message') {
      for (const e of n.exit ?? []) {
        const { id, style } = parseExit(e)
        for (const [slot, who] of slots)
          if (who === id) {
            slots.delete(slot)
            closeups.delete(id)
            leaving.push({ id, slot, style })
          }
      }
      const moves = (n.enter ?? []).map(parseEnter).filter((m) => m !== null)
      for (const parsed of moves) for (const [s, who] of slots) if (who === parsed.id) slots.delete(s)
      for (const parsed of moves) {
        const old = slots.get(parsed.slot)
        if (old && old !== parsed.id) leaving.push({ id: old, slot: parsed.slot, style: 'fade' })
        slots.set(parsed.slot, parsed.id)
        entering.set(parsed.id, { slot: parsed.slot, style: parsed.style })
      }
      if (n.speaker && n.expression) faces.set(n.speaker, n.expression)
      for (const [id, face] of Object.entries(n.faces ?? {})) faces.set(id, face)
      for (const [id, a] of Object.entries(n.act ?? {}))
        for (const m of Array.isArray(a) ? a : [a]) {
          if (m === 'black' || m === 'sig') shapes.set(id, m)
          else if (m === 'closeup') closeups.add(id)
          else if (m === 'normal') {
            shapes.delete(id)
            closeups.delete(id)
          }
        }
      if (n.mode === 'center') {
        if (n.clear) center = []
        center = [...center, { text: stripNotes(n.text), at: n.at ?? null }]
      } else {
        center = []
      }
    }
  }

  const cur = route[route.length - 1]
  const msg = cur.type === 'message' ? cur : null
  // 选项弹出时，上一句台词留在对话框里
  const before = cur.type === 'choice' ? route[route.length - 2] : undefined
  const line = msg ?? (before?.type === 'message' ? before : null)
  const acts = new Map<string, string[]>()
  for (const [id, a] of Object.entries(msg?.act ?? {})) acts.set(id, Array.isArray(a) ? a : [a])
  const emotes = new Map<string, string>(Object.entries(msg?.emotes ?? {}))
  if (msg?.speaker && msg.emoticon) emotes.set(msg.speaker, msg.emoticon)
  return {
    bg,
    transition,
    transitionSec,
    bgm,
    slots,
    faces,
    shapes,
    message: line && line.mode !== 'center' ? { ...line, text: stripNotes(line.text) } : null,
    center: line?.mode === 'center' ? center : [],
    video: cur.type === 'video' ? cur : null,
    choice: cur.type === 'choice' ? cur : null,
    changed: cur.type,
    tone,
    effects: (cur.fx ?? []).filter((fx) => fx.type !== 'tone' && fx.type !== 'camera'),
    entering,
    leaving,
    acts,
    closeups,
    emotes,
    sound: cur.sound ?? null,
    bgfx: cur.bgfx ?? null,
    camera,
    cameraSec
  }
}
