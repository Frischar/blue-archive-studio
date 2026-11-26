import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GripVertical } from 'lucide-react'
import { NODE_META, summarize, Tag } from '../episode/nodeMeta'
import { ASSET_MIME, readAssetDrag, useApplyAsset } from '../episode/useApplyAsset'
import { usePlayOrder, useWorkbench, useWorkbenchDispatch } from '../episode/store'
import type { Lane, StoryNode } from '../episode/types'
import { SEVERITY_COLOR, useNodeSeverity } from '../episode/useValidation'
import type { Severity } from '../../../shared/validate'
import { useReview } from '../components/ReviewPage'
import { visibleChanges } from '../../../shared/review'

const ROW_MIME = 'application/x-ba-node'
const LANE_COLORS = ['#d9a73b', '#5b8def', '#3fae7a', '#a072d9']

function queryWords(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean)
}

function nodeHit(node: StoryNode, words: string[]): boolean {
  if (!words.length) return true
  const s = summarize(node)
  const hay = [node.id, s.title, s.body ?? '', ...s.tags].join('\n').toLowerCase()
  return words.every((w) => hay.includes(w))
}

function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text
  const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'ig')
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0
    if (i > last) out.push(text.slice(last, i))
    out.push(
      <mark key={i} className="rounded-sm bg-[#fff495] px-px text-[#29415a]">
        {m[0]}
      </mark>
    )
    last = i + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

// 行的高亮：AI 待确认的，确认或驳回后消失；updated 是文件被外部改动
type Mark = 'pending-update' | 'pending-add' | 'pending-delete' | 'updated'
const MARKS: Record<Mark, { label: string; color: string; dashed?: boolean }> = {
  'pending-update': { label: '待确认修改', color: '#d9a73b' },
  'pending-add': { label: '待确认新增', color: '#3fae7a', dashed: true },
  'pending-delete': { label: '待确认删除', color: '#e5484d' },
  updated: { label: '已更新', color: '#5b8def' }
}

function NodeRow({
  node,
  index,
  selected,
  mark,
  selectId,
  severity,
  dropAbove,
  lane,
  merge,
  words,
  laneLabel,
  onDropTo
}: {
  node: StoryNode
  index: number | null
  selected: boolean
  mark?: Mark
  selectId?: string
  severity?: Severity
  dropAbove: boolean
  lane?: Lane
  merge?: boolean
  words: string[]
  laneLabel?: boolean
  onDropTo: (e: React.DragEvent, el: HTMLElement) => void
}) {
  const dispatch = useWorkbenchDispatch()
  const applyAsset = useApplyAsset()
  const meta = NODE_META[node.type]
  const Icon = meta.icon
  const s = summarize(node)
  const tint = mark ? MARKS[mark] : undefined
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const row = (
    <div
      ref={ref}
      role="button"
      draggable={index !== null && node.type !== 'choice' && words.length === 0}
      onDragStart={(e) => {
        e.dataTransfer.setData(ROW_MIME, node.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(ROW_MIME)) {
          e.preventDefault()
          onDropTo(e, e.currentTarget)
        } else if (e.dataTransfer.types.includes(ASSET_MIME)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes(ROW_MIME)) {
          e.preventDefault()
          onDropTo(e, e.currentTarget)
          return
        }
        const asset = readAssetDrag(e)
        if (!asset) return
        e.preventDefault()
        dispatch({ type: 'select', nodeId: node.id })
        applyAsset(asset, { target: node.id })
      }}
      onClick={() => dispatch({ type: 'select', nodeId: selectId ?? node.id })}
      style={tint && !selected ? { background: `${tint.color}14`, boxShadow: tint.dashed ? undefined : `inset 2px 0 0 ${tint.color}`, outline: tint.dashed ? `1px dashed ${tint.color}80` : undefined, outlineOffset: -1 } : undefined}
      className={`group relative flex w-full cursor-pointer gap-2 rounded-lg px-2 py-2 text-left transition-[background-color,box-shadow] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${mark === 'pending-add' ? 'ba-fade-in' : ''} ${
        selected ? 'bg-[var(--cds-fill-brand-subtle)] shadow-[inset_0_0_0_1px_var(--cds-clay)]' : 'hover:bg-[var(--cds-fill-ghost-hover)]'
      }`}
    >
      {dropAbove && <span className="pointer-events-none absolute inset-x-2 -top-px h-0.5 rounded bg-[var(--cds-clay)]" />}
      <GripVertical size={13} className="mt-0.5 shrink-0 cursor-grab text-[var(--cds-text-muted)] opacity-0 group-hover:opacity-100" />
      <span className="w-5 shrink-0 pt-px text-right font-mono text-[11px] text-[var(--cds-text-muted)]">
        {index === null ? '–' : index + 1}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span style={{ color: meta.color }}>
            <Icon size={12} />
          </span>
          {s.dot && <span className="size-2 shrink-0 rounded-full" style={{ background: s.dot }} />}
          <span className="text-xs font-semibold">
            <Highlight text={s.title} words={words} />
          </span>
          <span className="font-mono text-[10.5px] text-[var(--cds-text-muted)]">{node.id}</span>
          {severity && <span className="size-2 rounded-full" style={{ background: SEVERITY_COLOR[severity] }} title="检查发现问题" />}
          {tint && (
            <span className="rounded px-1 text-[10px]" style={{ background: `${tint.color}26`, color: tint.color }}>
              {tint.label}
            </span>
          )}
          {merge && <span className="rounded bg-[#d9a73b26] px-1 text-[10px] text-[#d9a73b]">汇合</span>}
        </span>
        {s.body && (
          <span className="mt-0.5 block whitespace-pre-line text-[13px] leading-relaxed">
            <Highlight text={s.body} words={words} />
          </span>
        )}
        {s.tags.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {s.tags.map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </span>
        )}
      </span>
    </div>
  )
  if (!lane) return row
  const color = LANE_COLORS[lane.option % LANE_COLORS.length]
  return (
    <div style={{ marginLeft: lane.depth * 14, borderLeft: `2px solid ${color}`, paddingLeft: 6 }}>
      {(laneLabel || lane.first) && (
        <div className="px-2 pt-1 text-[10.5px] font-medium" style={{ color }}>
          选项 {lane.option + 1}
        </div>
      )}
      {row}
    </div>
  )
}

// 中上：演出节点列表，按播放顺序排列；拖动左边的把手调整顺序
export function NodeList() {
  const { selectedNodeId, changedNodeIds } = useWorkbench()
  const review = useReview()
  const dispatch = useWorkbenchDispatch()
  const severity = useNodeSeverity()
  const { ordered, detached, looped, lanes } = usePlayOrder()
  const merges = new Set(ordered.flatMap((n) => (n.type === 'choice' && n.next ? [n.next] : [])))
  const [dropAt, setDropAt] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const words = useMemo(() => queryWords(query), [query])

  // 待确认的改动：修改、删除标在原来的行上；新增的节点还不在剧本里，按连线虚显示在前一个节点后面
  const pending = new Map<string, Mark>()
  const ghosts = new Map<string, StoryNode[]>()
  for (const p of review.proposals) {
    if (p.status !== 'open') continue
    const adds = new Map(p.changes.flatMap((c) => (c.kind === 'add' && c.after ? [[c.after.id, c.after] as const] : [])))
    for (const c of visibleChanges(p)) {
      if (c.nodeId && c.kind === 'update') pending.set(c.nodeId, 'pending-update')
      if (c.nodeId && c.kind === 'delete') pending.set(c.nodeId, 'pending-delete')
    }
    const exits = (n: StoryNode | null): (string | null | undefined)[] => (!n ? [] : n.type === 'choice' ? [...n.options.map((o) => o.next), n.next] : [n.next])
    for (const c of p.changes) {
      if (c.kind !== 'update') continue
      for (const head of exits(c.after)) {
        const line: StoryNode[] = []
        let id = head
        while (id && adds.has(id) && !line.some((n) => n.id === id)) {
          line.push(adds.get(id)!)
          id = adds.get(id)!.next
        }
        if (line.length && c.nodeId) ghosts.set(c.nodeId, [...(ghosts.get(c.nodeId) ?? []), ...line])
      }
    }
  }
  const markOf = (id: string): Mark | undefined => pending.get(id) ?? (changedNodeIds.includes(id) ? 'updated' : undefined)

  const shown = words.length ? ordered.filter((n) => nodeHit(n, words) || (ghosts.get(n.id)?.some((g) => nodeHit(g, words)) ?? false)) : ordered
  const shownDetached = words.length ? detached.filter((n) => nodeHit(n, words)) : detached
  const laneHead = new Map<string, string>()
  for (const n of shown) {
    const lane = lanes.get(n.id)
    if (!lane) continue
    const key = `${lane.choice}:${lane.option}`
    if (!laneHead.has(key)) laneHead.set(key, n.id)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'f') return
      const el = e.target as HTMLElement | null
      const ours = el === searchRef.current
      if (!ours && el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable)) return
      e.preventDefault()
      searchRef.current?.focus()
      searchRef.current?.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const jump = (dir: 1 | -1): void => {
    const ids = [...shown.filter((n) => nodeHit(n, words)), ...shownDetached].map((n) => n.id)
    if (!ids.length) return
    const cur = ids.indexOf(selectedNodeId ?? '')
    const at = cur < 0 ? 0 : (cur + dir + ids.length) % ids.length
    dispatch({ type: 'select', nodeId: ids[at] })
  }
  const matchCount = words.length
    ? new Set([...ordered, ...detached].filter((n) => nodeHit(n, words)).map((n) => n.id)).size +
      [...ghosts.values()].flat().filter((g) => nodeHit(g, words)).length
    : 0

  const where = (e: React.DragEvent, el: HTMLElement, i: number): number => {
    const r = el.getBoundingClientRect()
    return e.clientY < r.top + r.height / 2 ? i : i + 1
  }
  const finish = (e: React.DragEvent): void => {
    const id = e.dataTransfer.getData(ROW_MIME)
    const at = dropAt
    setDropAt(null)
    if (!id || at === null) return
    const after = at === 0 ? null : ordered[at - 1].id
    if (after !== id) dispatch({ type: 'node/reorder', nodeId: id, after })
  }

  return (
    <div className="flex flex-col" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropAt(null)}>
      <div className="sticky top-0 z-10 bg-[var(--cds-surface-2)] px-2 pb-1.5 pt-2">
        <div className="relative">
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('')
                e.currentTarget.blur()
              } else if (e.key === 'Enter' && words.length) {
                e.preventDefault()
                jump(e.shiftKey ? -1 : 1)
              }
            }}
            placeholder="搜台词、角色、编号（⌘F）"
            title="⌘F 或 Ctrl+F 聚焦。回车跳到下一处，Shift+回车跳到上一处，Esc 清空"
            className="h-7 w-full rounded-md bg-[var(--cds-fill-secondary)] px-2 pr-14 text-[12px] text-[var(--cds-text-primary)] outline-none placeholder:text-[var(--cds-text-muted)]"
          />
          {words.length > 0 && (
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10.5px] text-[var(--cds-text-muted)]">
              {matchCount} 处
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-0.5 p-2">
        {shown.map((node) => {
          const at = ordered.indexOf(node)
          return (
          <Fragment key={node.id}>
            <NodeRow
              node={node}
              index={at}
              selected={node.id === selectedNodeId}
              mark={markOf(node.id)}
              severity={severity.get(node.id)}
              dropAbove={!words.length && dropAt === at}
              lane={lanes.get(node.id)}
              laneLabel={laneHead.get(`${lanes.get(node.id)?.choice}:${lanes.get(node.id)?.option}`) === node.id}
              merge={merges.has(node.id)}
              words={words}
              onDropTo={(e, el) => {
                if (words.length) return
                if (e.type === 'drop') finish(e)
                else setDropAt(where(e, el, at))
              }}
            />
            {ghosts
              .get(node.id)
              ?.filter((g) => !words.length || nodeHit(g, words))
              .map((g) => (
                <NodeRow key={g.id} node={g} index={null} selected={false} mark="pending-add" selectId={node.id} dropAbove={false} lane={lanes.get(node.id)} words={words} onDropTo={() => undefined} />
              ))}
          </Fragment>
          )
        })}
        {!words.length && dropAt === ordered.length && <span className="mx-2 h-0.5 rounded bg-[var(--cds-clay)]" />}
        {words.length > 0 && shown.length === 0 && shownDetached.length === 0 && (
          <div className="px-3 py-6 text-center text-[12px] text-[var(--cds-text-muted)]">没有找到</div>
        )}
        {looped && <div className="px-3 py-1 text-[11px] text-[var(--cds-fill-danger)]">连线绕回了前面的节点，播放到这里停止</div>}
        {shownDetached.length > 0 && (
          <>
            <div className="mt-2 px-3 py-1 text-[11px] text-[var(--cds-text-secondary)]">未接入主线的节点</div>
            {shownDetached.map((node) => (
              <NodeRow
                key={node.id}
                node={node}
                index={null}
                selected={node.id === selectedNodeId}
                mark={markOf(node.id)}
                severity={severity.get(node.id)}
                dropAbove={false}
                words={words}
                onDropTo={() => undefined}
              />
            ))}
          </>
        )}
      </div>
    </div>
  )
}
