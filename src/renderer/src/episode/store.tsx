import { createContext, useContext, useMemo, useReducer, type Dispatch, type ReactNode } from 'react'
import { playOrder, sortByPlayOrder, type Episode, type PlayOrder, type StoryNode } from './types'
import { SAMPLE_EPISODE, SAMPLE_SCRIPT } from './sample'
import { diffNodes } from './parse'

// 工作台共享状态：五块面板都从这里读、往这里写，保证联动
export interface WorkbenchState {
  script: string
  episode: Episode
  selectedNodeId: string | null
  comments: Record<string, string>
  changedNodeIds: string[]
  past: Episode[]
}

export type NewNodeKind = 'message' | 'view' | 'music' | 'choice'

export type WorkbenchAction =
  | { type: 'node/update'; nodeId: string; patch: Partial<StoryNode> }
  | { type: 'comment/set'; nodeId: string; text: string }
  | { type: 'script/set'; script: string }
  | { type: 'episode/set'; episode: Episode }
  | { type: 'select'; nodeId: string | null }
  | { type: 'node/insert'; kind: NewNodeKind; after: string | null; patch?: Partial<StoryNode>; option?: number }
  | { type: 'node/duplicate'; nodeId: string }
  | { type: 'node/delete'; nodeId: string }
  | { type: 'node/reorder'; nodeId: string; after: string | null }
  | { type: 'undo' }
  | { type: 'load'; episode: Episode; script: string; comments: Record<string, string> }
  | { type: 'external/episode'; episode: Episode; quiet?: boolean }
  | { type: 'external/script'; script: string }
  | { type: 'external/comments'; comments: Record<string, string> }

function updateNode(episode: Episode, id: string, patch: Partial<StoryNode>): Episode {
  return {
    ...episode,
    nodes: episode.nodes.map((n) => (n.id === id ? ({ ...n, ...patch } as StoryNode) : n))
  }
}

const ID_PREFIX: Record<StoryNode['type'], string> = { message: 'l', view: 'v', music: 'm', video: 'vid', choice: 'c' }

function newId(episode: Episode, type: StoryNode['type']): string {
  const prefix = ID_PREFIX[type]
  const used = new Set(episode.nodes.map((n) => n.id))
  let n = episode.nodes.filter((x) => x.id.startsWith(prefix)).length + 1
  while (used.has(`${prefix}${n}`)) n++
  return `${prefix}${n}`
}

function blankNode(episode: Episode, kind: NewNodeKind, after: StoryNode | undefined): StoryNode {
  const { ordered } = playOrder(episode)
  const upto = after ? ordered.slice(0, ordered.findIndex((n) => n.id === after.id) + 1) : ordered
  const id = newId(episode, kind)
  if (kind === 'view') {
    const lastView = [...upto].reverse().find((n) => n.type === 'view')
    return { id, type: 'view', bg: lastView?.type === 'view' ? lastView.bg : '', transition: 'fade' }
  }
  if (kind === 'music') return { id, type: 'music', bgm: null }
  if (kind === 'choice') return { id, type: 'choice', options: [{ text: '选项一' }, { text: '选项二' }] }
  const lastLine = [...upto].reverse().find((n) => n.type === 'message')
  return { id, type: 'message', speaker: lastLine?.type === 'message' ? lastLine.speaker : null, text: '' }
}

// 把指向 from 的连线都改到 to，选项的分支入口也算
function retarget(n: StoryNode, from: string, to: string | null): StoryNode {
  const moved = n.next === from ? ({ ...n, next: to } as StoryNode) : n
  if (moved.type !== 'choice' || !moved.options.some((o) => o.next === from)) return moved
  return { ...moved, options: moved.options.map((o) => (o.next === from ? { ...o, next: to } : o)) }
}

// 接在选项后面 = 放到某个分支的开头，汇合节点不变
function insertInOption(episode: Episode, node: StoryNode, choice: StoryNode & { type: 'choice' }, option: number): Episode {
  const placed = { ...node, next: choice.options[option]?.next ?? choice.next ?? null } as StoryNode
  const options = choice.options.map((o, i) => (i === option ? { ...o, next: node.id } : o))
  return { ...episode, nodes: [...episode.nodes.map((n) => (n.id === choice.id ? { ...choice, options } : n)), placed] }
}

function insertAfter(episode: Episode, node: StoryNode, afterId: string | null, option = 0): Episode {
  const { ordered } = playOrder(episode)
  const after = episode.nodes.find((n) => n.id === afterId) ?? ordered[ordered.length - 1]
  if (!after) return { ...episode, start: node.id, nodes: [...episode.nodes, { ...node, next: null }] }
  if (after.type === 'choice') return insertInOption(episode, node, after, option)
  const pos = after.pos ? { x: after.pos.x + 40, y: after.pos.y + 120 } : undefined
  const placed = { ...node, next: after.next ?? null, ...(pos ? { pos } : {}) } as StoryNode
  return {
    ...episode,
    nodes: [...episode.nodes.map((n) => (n.id === after.id ? ({ ...n, next: node.id } as StoryNode) : n)), placed]
  }
}

const EDITS = new Set<WorkbenchAction['type']>(['node/update', 'node/insert', 'node/duplicate', 'node/delete', 'node/reorder', 'episode/set'])
const HISTORY = 100

const REORDERS = new Set<WorkbenchAction['type']>(['node/insert', 'node/duplicate', 'node/reorder'])

function reducer(state: WorkbenchState, action: WorkbenchAction): WorkbenchState {
  let next = apply(state, action)
  if (REORDERS.has(action.type) && next.episode !== state.episode) next = { ...next, episode: sortByPlayOrder(next.episode) }
  if (EDITS.has(action.type) && next.episode !== state.episode) return { ...next, past: [...state.past, state.episode].slice(-HISTORY) }
  return next
}

function apply(state: WorkbenchState, action: WorkbenchAction): WorkbenchState {
  switch (action.type) {
    case 'script/set':
      return { ...state, script: action.script }
    case 'episode/set':
      return { ...state, episode: action.episode }
    case 'select':
      return {
        ...state,
        selectedNodeId: action.nodeId,
        changedNodeIds: state.changedNodeIds.filter((id) => id !== action.nodeId)
      }
    case 'load':
      return {
        ...state,
        past: [],
        episode: action.episode,
        script: action.script,
        comments: action.comments,
        changedNodeIds: [],
        selectedNodeId: action.episode.start
      }
    case 'external/episode': {
      // 审批确认写入的是人自己点的，不用再标
      const changed = action.quiet ? [] : diffNodes(state.episode, action.episode)
      return {
        ...state,
        past: [],
        episode: action.episode,
        changedNodeIds: [...new Set([...state.changedNodeIds, ...changed])].filter((id) =>
          action.episode.nodes.some((n) => n.id === id)
        )
      }
    }
    case 'external/script':
      return { ...state, script: action.script }
    case 'external/comments':
      return { ...state, comments: action.comments }
    case 'node/update':
      return { ...state, episode: updateNode(state.episode, action.nodeId, action.patch) }
    case 'node/insert': {
      const after = state.episode.nodes.find((n) => n.id === action.after)
      const node = { ...blankNode(state.episode, action.kind, after), ...action.patch } as StoryNode
      return { ...state, episode: insertAfter(state.episode, node, action.after, action.option), selectedNodeId: node.id }
    }
    case 'node/duplicate': {
      const src = state.episode.nodes.find((n) => n.id === action.nodeId)
      if (!src || src.type === 'choice') return state
      const node = { ...structuredClone(src), id: newId(state.episode, src.type) } as StoryNode
      delete node.official
      return { ...state, episode: insertAfter(state.episode, node, src.id), selectedNodeId: node.id }
    }
    case 'node/delete': {
      const gone = state.episode.nodes.find((n) => n.id === action.nodeId)
      if (!gone) return state
      const { ordered, lanes } = playOrder(state.episode)
      const at = ordered.findIndex((n) => n.id === gone.id)
      const follow = gone.next ?? null
      // 删选项时它的分支一起删，能撤销
      const removed = new Set([gone.id])
      for (const n of ordered) {
        const lane = lanes.get(n.id)
        if (lane && removed.has(lane.choice)) removed.add(n.id)
      }
      const nodes = state.episode.nodes.filter((n) => !removed.has(n.id)).map((n) => retarget(n, gone.id, follow))
      const start = state.episode.start === gone.id ? follow : state.episode.start
      const select = follow ?? (at > 0 ? ordered[at - 1].id : null)
      const comments = { ...state.comments }
      for (const id of removed) delete comments[id]
      return { ...state, episode: { ...state.episode, start, nodes }, selectedNodeId: select, comments }
    }
    case 'node/reorder': {
      const node = state.episode.nodes.find((n) => n.id === action.nodeId)
      if (!node || node.type === 'choice' || action.after === node.id) return state
      const follow = node.next ?? null
      let nodes = state.episode.nodes.map((n) => retarget(n, node.id, follow))
      let start = state.episode.start === node.id ? follow : state.episode.start
      if (action.after === null) {
        nodes = nodes.map((n) => (n.id === node.id ? ({ ...n, next: start } as StoryNode) : n))
        start = node.id
      } else {
        const after = nodes.find((n) => n.id === action.after)
        if (!after) return state
        if (after.type === 'choice') {
          const rest = nodes.filter((n) => n.id !== node.id)
          return { ...state, episode: insertInOption({ ...state.episode, start, nodes: rest }, node, after, 0) }
        }
        const afterNext = after.next ?? null
        nodes = nodes.map((n) =>
          n.id === after.id ? ({ ...n, next: node.id } as StoryNode) : n.id === node.id ? ({ ...n, next: afterNext } as StoryNode) : n
        )
      }
      return { ...state, episode: { ...state.episode, start, nodes } }
    }
    case 'undo': {
      const prev = state.past[state.past.length - 1]
      if (!prev) return state
      const selected = prev.nodes.some((n) => n.id === state.selectedNodeId) ? state.selectedNodeId : prev.start
      return { ...state, episode: prev, past: state.past.slice(0, -1), selectedNodeId: selected }
    }
    case 'comment/set':
      return { ...state, comments: { ...state.comments, [action.nodeId]: action.text } }
  }
}

const initialState: WorkbenchState = {
  script: SAMPLE_SCRIPT,
  episode: SAMPLE_EPISODE,
  selectedNodeId: SAMPLE_EPISODE.start,
  comments: {},
  changedNodeIds: [],
  past: []
}

const StateContext = createContext<WorkbenchState>(initialState)
const DispatchContext = createContext<Dispatch<WorkbenchAction>>(() => {})

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  return (
    <StateContext.Provider value={state}>
      <DispatchContext.Provider value={dispatch}>{children}</DispatchContext.Provider>
    </StateContext.Provider>
  )
}

export const useWorkbench = (): WorkbenchState => useContext(StateContext)
export const useWorkbenchDispatch = (): Dispatch<WorkbenchAction> => useContext(DispatchContext)

export { playOrder, type PlayOrder }

export function usePlayOrder(): PlayOrder {
  const { episode } = useWorkbench()
  return useMemo(() => playOrder(episode), [episode])
}
