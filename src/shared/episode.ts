import type { Effect } from './effects'

// 演出文件格式，主进程（MCP、检查器）与界面共用；素材名一律用素材清单里的 ID
// 一集由若干节点组成，节点之间用 next 连线；播放顺序 = 从 start 沿 next 走下去。

// 站位编号 1~5，从左到右
export type Slot = 1 | 2 | 3 | 4 | 5

interface NodeBase {
  id: string
  next?: string | null
  pos?: { x: number; y: number }
  fx?: Effect[]
  // 本节点开始时播的音效（素材清单 sfx 里的 ID，如 SE_Door_01）
  sound?: string | null
  // 背景特效：这个节点期间持续的氛围效果（dust / flashback / rain / focusline …，见 effects.ts 的 BG_FX）；
  // 连续几个节点写同一个就一直持续，不写就停
  bgfx?: string | null
  // 从官方剧情导入时保留的原始指令，只用来对照，播放时不读
  official?: string
}

export interface ViewNode extends NodeBase {
  type: 'view'
  bg: string
  transition?: 'fade' | 'cut' | null
  // 淡入秒数，缺省 0.5
  transitionSec?: number | null
}

export interface MessageNode extends NodeBase {
  type: 'message'
  speaker: string | null
  // 对话框里显示的名字，缺省用说话人的名字；旁白也可以写（如「？？？」）
  name?: string | null
  // 名字后面的小字，缺省用说话人的学校（如「対策委員会」）
  nick?: string | null
  text: string
  expression?: string | null
  // 说话人头上的气泡，用官方气泡 ID，如 Emoticon_Dot（……）、Emoticon_Sweat
  emoticon?: string | null
  // 本句开始时登场 / 换位的角色，格式 "角色ID@站位"，可加入场方式 ":left" / ":right"（滑入）/ ":instant"（直接出现），缺省淡入
  enter?: string[]
  // 本句开始时退场的角色 ID，可加 ":left" / ":right"（滑出）/ ":instant"，缺省淡出
  exit?: string[]
  act?: Record<string, string | string[]>
  faces?: Record<string, string>
  emotes?: Record<string, string>
  // dialog（缺省）= 底部对话框；center = 画面中央浮现的文字（读信、内心独白），连续的 center 句会叠在一起
  mode?: 'dialog' | 'center'
  // center 文字的位置，官方坐标 [x, y]：画面中心为 0，y 向上，范围约 ±960 × ±540
  at?: [number, number] | null
  // center 句：先清掉之前叠着的文字
  clear?: boolean
  // 字号倍率，1 = 正常；官方 #fontsize 的 64 对应 1（喊叫用 1.3~1.6，小声 0.8）
  size?: number | null
  // 高亮的角色 ID，其余在场角色变暗；缺省时高亮说话人
  highlight?: string | null
  // 以下两项先留字段，接配音后按语音长度算停留时长
  voice?: string | null
  duration?: number | null
}

export interface VideoNode extends NodeBase {
  type: 'video'
  src: string
  // 跳过视频后是否保留其中的 BGM 等（未实现）
  skippable?: boolean
}

export interface MusicNode extends NodeBase {
  type: 'music'
  // null 表示停止当前 BGM
  bgm: string | null
  fade?: number | null
}

// 角色动作。前 7 个是官方动画片段，其余按官方演出效果复刻
export const MOTIONS = ['greeting', 'jump', 'shake', 'shake2', 'falldownL', 'falldownR', 'flip', 'hophop', 'stiff', 'closeup', 'black', 'sig', 'normal'] as const
export type Motion = (typeof MOTIONS)[number]

export type MoveStyle = 'fade' | 'left' | 'right' | 'instant'
export function parseEnter(entry: string): { id: string; slot: number; style: MoveStyle } | null {
  const m = /^(.+)@([1-5])(?::(fade|left|right|instant))?$/.exec(entry)
  return m ? { id: m[1], slot: Number(m[2]), style: (m[3] as MoveStyle) ?? 'fade' } : null
}
export function parseExit(entry: string): { id: string; style: MoveStyle } {
  const m = /^(.+?)(?::(fade|left|right|instant))?$/.exec(entry)!
  return { id: m[1], style: (m[2] as MoveStyle) ?? 'fade' }
}

// 选项：弹出按钮让老师选，每个选项走自己的一段线，走完回到 next（汇合节点）；next 留空的选项直接到汇合节点
export interface ChoiceOption {
  text: string
  next?: string | null
}

export interface ChoiceNode extends NodeBase {
  type: 'choice'
  options: ChoiceOption[]
}

export type StoryNode = ViewNode | MessageNode | VideoNode | MusicNode | ChoiceNode

// 台词里 ~~ ~~ 之间是对 AI 许的愿，不进舞台、成片和字幕
export const NOTE_RE = /~~([\s\S]*?)~~/g
export const stripNotes = (text: string): string => (text.includes('~~') ? text.replace(NOTE_RE, '').trim() : text)

// 播放节奏：打字速度（字/秒）、最后一个字淡入占的字数，舞台、渲染、时长估算共用
export const TYPE_SPEED = 32
export const CHAR_FADE = 4
export type StoryNodeType = StoryNode['type']

export interface Episode {
  episode: number
  title?: string
  start: string | null
  nodes: StoryNode[]
}

// 节点属于哪个选项的分支：depth 是嵌套层数，first 表示这条分支的第一个节点
export interface Lane {
  choice: string
  option: number
  depth: number
  first: boolean
}

export interface PlayOrder {
  ordered: StoryNode[]
  detached: StoryNode[]
  looped: boolean
  lanes: Map<string, Lane>
}

// 列表顺序：主线从 start 沿 next 走，遇到选项先把各分支依次列出来，再接汇合节点
export function playOrder(episode: Episode): PlayOrder {
  const byId = new Map(episode.nodes.map((n) => [n.id, n]))
  const seen = new Set<string>()
  const ordered: StoryNode[] = []
  const lanes = new Map<string, Lane>()
  let looped = false
  const walk = (from: string | null | undefined, stop: string | null, lane: Omit<Lane, 'first'> | null): void => {
    let cur = from ? byId.get(from) : undefined
    let first = true
    while (cur && cur.id !== stop) {
      if (seen.has(cur.id)) {
        if (!lane) looped = true
        return
      }
      seen.add(cur.id)
      ordered.push(cur)
      if (lane) lanes.set(cur.id, { ...lane, first })
      first = false
      if (cur.type === 'choice') {
        const { id, next } = cur
        const depth = (lane?.depth ?? 0) + 1
        ;(cur.options ?? []).forEach((o, option) => walk(o.next, next ?? null, { choice: id, option, depth }))
      }
      cur = cur.next ? byId.get(cur.next) : undefined
    }
  }
  walk(episode.start, null, null)
  const detached = episode.nodes.filter((n) => !seen.has(n.id))
  return { ordered, detached, looped, lanes }
}

// 选了哪个选项：选项节点 ID → 第几个，没记的按第一个
export type Picks = ReadonlyMap<string, number>

export function nextNodeId(node: StoryNode, picks?: Picks): string | null {
  if (node.type === 'choice') return node.options[picks?.get(node.id) ?? 0]?.next ?? node.next ?? null
  return node.next ?? null
}

// 从开头走到 target 的路线：选项优先走 picks 记的，target 在别的分支里就走那条
export function routeTo(ordered: StoryNode[], target: string | null, picks?: Picks): StoryNode[] {
  const byId = new Map(ordered.map((n) => [n.id, n]))
  const dead = new Set<string>()
  const find = (from: string | null): StoryNode[] | null => {
    const path: StoryNode[] = []
    let id = from
    while (id && !dead.has(id)) {
      const n = byId.get(id)
      if (!n) return null
      dead.add(id)
      path.push(n)
      if (id === target) return path
      if (n.type === 'choice') {
        const pick = picks?.get(n.id) ?? 0
        const order = [pick, ...n.options.keys()].filter((v, i, a) => a.indexOf(v) === i)
        for (const i of order) {
          const rest = find(n.options[i]?.next ?? n.next ?? null)
          if (rest) return [...path, ...rest]
        }
        return null
      }
      id = n.next ?? null
    }
    return null
  }
  return find(ordered[0]?.id ?? null) ?? []
}

// 按 picks 从头走到尾的完整路线
export function playRoute(ordered: StoryNode[], picks?: Picks): StoryNode[] {
  const byId = new Map(ordered.map((n) => [n.id, n]))
  const seen = new Set<string>()
  const route: StoryNode[] = []
  let cur = ordered[0]
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    route.push(cur)
    const id = nextNodeId(cur, picks)
    cur = (id ? byId.get(id) : undefined) as StoryNode
  }
  return route
}

// 一条路线上每个选项实际走的是第几个
export function picksOf(route: StoryNode[]): Map<string, number> {
  const picks = new Map<string, number>()
  route.forEach((n, i) => {
    if (n.type !== 'choice') return
    const after = route[i + 1]?.id ?? null
    const k = n.options.findIndex((o) => (o.next ?? n.next ?? null) === after)
    if (k >= 0) picks.set(n.id, k)
  })
  return picks
}

export function sortByPlayOrder(episode: Episode): Episode {
  if (new Set(episode.nodes.map((n) => n.id)).size !== episode.nodes.length) return episode
  const { ordered, detached } = playOrder(episode)
  return { ...episode, nodes: [...ordered, ...detached] }
}
