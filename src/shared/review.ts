import { sortByPlayOrder, type Episode, type StoryNode } from './episode'

// 审批：AI 不直接改剧本，只提交修改请求；人逐处决定，接受的才写进去。人也可以给 AI 派任务

export type ChangeKind = 'add' | 'update' | 'delete' | 'meta'
export type Decision = 'pending' | 'accepted' | 'rejected'

export interface ReviewChange {
  id: string
  kind: ChangeKind
  nodeId: string | null
  before: StoryNode | null
  after: StoryNode | null
  // kind 为 meta 时：改标题或起始节点
  meta?: { title?: string; start?: string | null }
  decision: Decision
  note?: string
}

export interface ProposalReason {
  observation: string
  improvement: string
  original: string
}

export interface Proposal {
  id: string
  createdAt: number
  reason: ProposalReason
  task?: string
  status: 'open' | 'closed'
  closedAt?: number
  changes: ReviewChange[]
  // 已用到的改动编号，追加修改时接着往下编
  changeSeq?: number
}

export interface ReviewTask {
  id: string
  text: string
  from?: string | null
  to?: string | null
  status: 'open' | 'done'
  createdAt: number
  closedAt?: number
}

export interface ReviewFile {
  seq: number
  proposals: Proposal[]
  tasks: ReviewTask[]
}

export const EMPTY_REVIEW: ReviewFile = { seq: 0, proposals: [], tasks: [] }

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

// 两版节点之间改了哪些字段
export function changedFields(before: StoryNode | null, after: StoryNode | null): string[] {
  const a = (before ?? {}) as unknown as Record<string, unknown>
  const b = (after ?? {}) as unknown as Record<string, unknown>
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same(a[k], b[k]))
}

// 比较两版演出，得出一处处改动
export function diffEpisodes(before: Episode, after: Episode): ReviewChange[] {
  const old = new Map(before.nodes.map((n) => [n.id, n]))
  const now = new Map(after.nodes.map((n) => [n.id, n]))
  const changes: Omit<ReviewChange, 'id'>[] = []
  for (const n of after.nodes) {
    const o = old.get(n.id)
    if (!o) changes.push({ kind: 'add', nodeId: n.id, before: null, after: n, decision: 'pending' })
    else if (!same(o, n)) changes.push({ kind: 'update', nodeId: n.id, before: o, after: n, decision: 'pending' })
  }
  for (const n of before.nodes) if (!now.has(n.id)) changes.push({ kind: 'delete', nodeId: n.id, before: n, after: null, decision: 'pending' })
  const meta: NonNullable<ReviewChange['meta']> = {}
  if (before.title !== after.title) meta.title = after.title
  if (before.start !== after.start) meta.start = after.start
  if (Object.keys(meta).length) changes.push({ kind: 'meta', nodeId: null, before: null, after: null, meta, decision: 'pending' })
  return changes.map((c, i) => ({ ...c, id: `c${i + 1}` }))
}

// 追加修改：内容没变的改动沿用原编号，人在审批页去掉的那几处才不会指到别的改动上；变过的换新编号，由人重新看
export function replaceChanges(p: Proposal, next: ReviewChange[]): void {
  const key = (c: ReviewChange): string => JSON.stringify([c.kind, c.nodeId, c.before, c.after, c.meta])
  const ids = new Map(p.changes.map((c) => [key(c), c.id]))
  let seq = Math.max(p.changeSeq ?? 0, ...p.changes.map((c) => Number(c.id.slice(1)) || 0))
  p.changes = next.map((c) => ({ ...c, id: ids.get(key(c)) ?? `c${++seq}` }))
  p.changeSeq = seq
}

// 把决定好的改动落到现在的剧本上：update 只改 AI 动过的字段，人后来改的其他字段不受影响；被删和被拒绝新增的节点，指向它们的连线接到它们的下一个
export function applyChanges(episode: Episode, changes: ReviewChange[], accept: (c: ReviewChange) => boolean): Episode {
  let nodes = [...episode.nodes]
  let { title, start } = episode
  const skipTo = new Map<string, string | null>()
  for (const c of changes) {
    const taken = accept(c)
    if (c.kind === 'meta') {
      if (!taken) continue
      if (c.meta && 'title' in c.meta) title = c.meta.title
      if (c.meta && 'start' in c.meta) start = c.meta.start ?? null
    } else if (c.kind === 'add' && c.after) {
      const added = c.after
      if (!taken) skipTo.set(added.id, added.next ?? null)
      else if (nodes.some((n) => n.id === added.id)) nodes = nodes.map((n) => (n.id === added.id ? added : n))
      else nodes.push(added)
    } else if (c.kind === 'update' && taken && c.after) {
      const fields = changedFields(c.before, c.after)
      const after = c.after as unknown as Record<string, unknown>
      nodes = nodes.map((n) => {
        if (n.id !== c.nodeId) return n
        const patched = { ...n } as unknown as Record<string, unknown>
        for (const k of fields) {
          if (k in after) patched[k] = after[k]
          else delete patched[k]
        }
        return patched as unknown as StoryNode
      })
    } else if (c.kind === 'delete' && taken && c.nodeId) {
      const gone = nodes.find((n) => n.id === c.nodeId)
      if (gone) skipTo.set(gone.id, gone.next ?? null)
    }
  }
  const skip = (id: string | null | undefined): string | null => {
    let cur = id ?? null
    const seen = new Set<string>()
    while (cur && skipTo.has(cur) && !seen.has(cur)) {
      seen.add(cur)
      cur = skipTo.get(cur) ?? null
    }
    return cur && skipTo.has(cur) ? null : cur
  }
  nodes = nodes
    .filter((n) => !skipTo.has(n.id))
    .map((n) => {
      const next = n.next ? { next: skip(n.next) } : {}
      if (n.type !== 'choice') return { ...n, ...next } as StoryNode
      return { ...n, ...next, options: n.options.map((o) => (o.next ? { ...o, next: skip(o.next) } : o)) } as StoryNode
    })
  start = skip(start)
  if (!start && nodes.length) start = nodes[0].id
  return sortByPlayOrder({ ...episode, title, start, nodes })
}

// 只动连线的改动（next、选项的分支入口）：有新增或删除时它只是配套，不单独拿出来问人
export function isWiring(c: ReviewChange): boolean {
  if (c.kind !== 'update' || !c.before || !c.after) return false
  const strip = (n: StoryNode): unknown => ({ ...n, next: null, ...(n.type === 'choice' ? { options: n.options.map((o) => o.text) } : {}) })
  return same(strip(c.before), strip(c.after))
}

// 给人看的改动：有新增或删除时，把配套的连线藏起来
export function visibleChanges(p: Proposal): ReviewChange[] {
  const structural = p.changes.some((c) => c.kind === 'add' || c.kind === 'delete')
  return structural ? p.changes.filter((c) => !isWiring(c)) : p.changes
}

// 确认或驳回一条请求：excluded 是人单独去掉的几处；配套连线跟着它服务的新增、删除走
export function settle(p: Proposal, accept: boolean, excluded: string[]): void {
  const shown = new Set(visibleChanges(p).map((c) => c.id))
  for (const c of p.changes) if (shown.has(c.id)) c.decision = accept && !excluded.includes(c.id) ? 'accepted' : 'rejected'
  const kept = p.changes.some((c) => shown.has(c.id) && c.decision === 'accepted' && (c.kind === 'add' || c.kind === 'delete'))
  for (const c of p.changes) if (!shown.has(c.id)) c.decision = kept ? 'accepted' : 'rejected'
}

// 这处改动碰到的字段里，人在提交之后又改过的
export function conflicts(current: StoryNode | undefined, c: ReviewChange): string[] {
  if (c.kind !== 'update' || !current || !c.before) return []
  const now = current as unknown as Record<string, unknown>
  const was = c.before as unknown as Record<string, unknown>
  return changedFields(c.before, c.after).filter((k) => !same(now[k], was[k]))
}
