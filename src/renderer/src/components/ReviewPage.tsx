import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { CdsButton } from '../ui/CdsButton'
import { useWorkbench, useWorkbenchDispatch } from '../episode/store'
import { EPISODE_ID } from '../episode/useWorkspaceSync'
import { summarize } from '../episode/nodeMeta'
import { castName } from '../episode/cast'
import { bgName, bgmName, emoticonName } from '../assets/labels'
import { EMPTY_REVIEW, changedFields, conflicts, visibleChanges, type Proposal, type ReviewChange, type ReviewFile } from '../../../shared/review'
import type { StoryNode } from '../episode/types'

// 当前这集的修改和任务，AI 提交后实时刷新
export function useReview(): ReviewFile {
  const [review, setReview] = useState<ReviewFile>(EMPTY_REVIEW)
  useEffect(() => {
    const api = window.electronAPI?.review
    if (!api) return
    void api.get(EPISODE_ID).then(setReview)
    return api.onChanged((episode, next) => {
      if (episode === EPISODE_ID) setReview(next)
    })
  }, [])
  return review
}

interface Settled {
  id: string
  text: string
}
let showSettled: ((s: Settled) => void) | null = null
const UNDO_MS = 5000

// 确认或驳回后底部的小提示，几秒内可以撤销
export function ReviewToast() {
  const [settled, setSettled] = useState<Settled | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    showSettled = (s) => {
      setError(null)
      setSettled(s)
    }
    return () => {
      showSettled = null
    }
  }, [])
  useEffect(() => {
    if (!settled) return
    const t = setTimeout(() => setSettled(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [settled])
  const undo = (id: string): void => {
    window.electronAPI?.review.undo(EPISODE_ID, id).then(
      () => setSettled(null),
      (e: Error) => setError(e.message.replace(/^.*Error: /, ''))
    )
  }
  return (
    <AnimatePresence>
      {settled && (
        <motion.div
          initial={{ opacity: 0, y: 12, x: '-50%' }}
          animate={{ opacity: 1, y: 0, x: '-50%' }}
          exit={{ opacity: 0, y: 8, x: '-50%' }}
          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
          className="fixed bottom-5 left-1/2 z-40 flex h-9 items-center gap-3 rounded-lg bg-neutral-900 pl-3.5 pr-1.5 text-[12.5px] text-white shadow-lg dark:bg-neutral-700"
        >
          <span>{error ?? settled.text}</span>
          {!error && (
            <button type="button" className="ba-press rounded-md px-2 py-1 font-medium text-[#FFF495] hover:bg-white/10" onClick={() => undo(settled.id)}>
              撤销
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const FIELD_CN: Record<string, string> = {
  text: '台词', speaker: '说话人', name: '名字', nick: '小字', expression: '表情', emoticon: '气泡', emotes: '其他人的气泡', faces: '其他人的表情',
  act: '动作', enter: '登场', exit: '退场', highlight: '高亮', mode: '显示方式', size: '字号', sound: '音效', bgfx: '背景特效', fx: '特效',
  bg: '背景', transition: '转场', transitionSec: '转场秒数', bgm: 'BGM', fade: '淡入', next: '接到', options: '选项', at: '位置', clear: '清屏'
}

const plain = (v: unknown): string => {
  if (v === undefined || v === null || v === '') return '无'
  if (Array.isArray(v)) return v.map(plain).join('、')
  if (typeof v === 'object') return Object.entries(v).map(([k, x]) => `${castName(k)} ${plain(x)}`).join('、')
  return String(v)
}

const BG_FX_CN: Record<string, string> = {
  dust: '光尘', bigdust: '尘土', ash: '灰烬', embers: '火星', fire: '火光', flashback: '回忆滤镜', red: '红色滤镜', gray: '黑白', sepia: '老照片',
  focusline: '集中线', rain: '雨', snow: '雪', snowstorm: '暴风雪', mist: '雾', sandstorm: '沙尘暴', shining: '闪光', sakura: '樱花', grain: '胶片噪点', tvnoise: '电视雪花'
}

// 字段值换成人话，比如气泡、背景、说话人用中文名
const fieldValue = (k: string, v: unknown): string => {
  if (typeof v !== 'string' || !v) return plain(v)
  if (k === 'emoticon') return emoticonName(v)
  if (k === 'speaker' || k === 'highlight') return castName(v)
  if (k === 'bg') return bgName(v)
  if (k === 'bgm') return bgmName(v)
  if (k === 'bgfx') return BG_FX_CN[v] ?? v
  return v
}

const lineOf = (n: StoryNode | null): string => (n ? (summarize(n).body ?? summarize(n).title) : '')

function FieldLines({ change }: { change: ReviewChange }) {
  const before = (change.before ?? {}) as unknown as Record<string, unknown>
  const after = (change.after ?? {}) as unknown as Record<string, unknown>
  return (
    <>
      {changedFields(change.before, change.after).map((k) => {
        if (k === 'text')
          return (
            <span key={k} className="block leading-relaxed">
              <span className="text-[var(--cds-text-muted)] line-through">{plain(before[k])}</span>
              <span className="block">{plain(after[k])}</span>
            </span>
          )
        if (k === 'options') {
          const was = (before[k] ?? []) as { text: string; next?: string | null }[]
          const now = (after[k] ?? []) as { text: string; next?: string | null }[]
          return now.map((o, i) =>
            o.text !== was[i]?.text || o.next !== was[i]?.next ? (
              <span key={i} className="block text-[var(--cds-text-secondary)]">
                选项「{o.text}」{o.text !== was[i]?.text ? `（原来是「${was[i]?.text ?? '无'}」）` : '接上新的分支'}
              </span>
            ) : null
          )
        }
        const had = before[k] !== undefined && before[k] !== null
        return (
          <span key={k} className="block text-[var(--cds-text-secondary)]">
            {FIELD_CN[k] ?? k}：{had ? `${fieldValue(k, before[k])} → ` : ''}
            {fieldValue(k, after[k])}
          </span>
        )
      })}
    </>
  )
}

function ChangeRow({ change, removable, removed, onToggle, onJump }: { change: ReviewChange; removable: boolean; removed: boolean; onToggle: () => void; onJump: () => void }) {
  const node = change.after ?? change.before
  const who = node ? summarize(node).title : '本集信息'
  return (
    <div className={`group relative rounded-md px-2 py-1.5 text-[12.5px] transition-[background-color,opacity] duration-200 hover:bg-[var(--cds-fill-ghost-hover)] ${removed ? 'opacity-40' : ''}`}>
      <button type="button" onClick={onJump} className="block w-full min-w-0 cursor-pointer pr-5 text-left">
        <span className="mb-0.5 block text-[11px] text-[var(--cds-text-muted)]">
          {change.kind === 'add' ? '新增' : change.kind === 'delete' ? '删除' : '修改'} · {who}
        </span>
        {change.kind === 'update' && <FieldLines change={change} />}
        {change.kind === 'add' && <span className="block whitespace-pre-line leading-relaxed">{lineOf(change.after)}</span>}
        {change.kind === 'delete' && <span className="block whitespace-pre-line leading-relaxed text-[var(--cds-text-muted)] line-through">{lineOf(change.before)}</span>}
        {change.kind === 'meta' && <span className="block">{plain(change.meta)}</span>}
      </button>
      {removable && (
        <button
          type="button"
          title={removed ? '放回这一处' : '这一处不要'}
          onClick={onToggle}
          className="ba-press absolute right-1 top-1 rounded p-0.5 text-[var(--cds-text-muted)] opacity-0 transition-opacity hover:text-[var(--cds-text-primary)] group-hover:opacity-100"
        >
          <X size={13} />
        </button>
      )}
    </div>
  )
}

// 一条修改：AI 为什么改、改了什么，确认就写进剧本，驳回就作废
function ProposalCard({ p, only }: { p: Proposal; only?: (c: ReviewChange) => boolean }) {
  const api = window.electronAPI!.review
  const dispatch = useWorkbenchDispatch()
  const { episode } = useWorkbench()
  const [removed, setRemoved] = useState<string[]>([])
  const shown = visibleChanges(p)
  const rows = only ? shown.filter(only) : shown
  const clash = shown.flatMap((c) => conflicts(episode.nodes.find((n) => n.id === c.nodeId), c))
  const toggle = (id: string): void => setRemoved((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]))
  const allGone = shown.every((c) => removed.includes(c.id))
  const settle = (accept: boolean): void => {
    void api.resolve(EPISODE_ID, p.id, accept, accept ? removed : []).then(() => showSettled?.({ id: p.id, text: accept ? '已修改' : '已驳回' }))
  }
  return (
    <div className="flex flex-col gap-1.5 rounded-lg bg-[var(--cds-fill-secondary)] py-2.5">
      <p className="px-4 text-[12.5px] leading-relaxed">{p.reason.improvement || p.reason.observation}</p>
      <div className="flex flex-col px-2">
        {rows.map((c) => (
          <ChangeRow
            key={c.id}
            change={c}
            removable={shown.length > 1}
            removed={removed.includes(c.id)}
            onToggle={() => toggle(c.id)}
            onJump={() => c.nodeId && episode.nodes.some((n) => n.id === c.nodeId) && dispatch({ type: 'select', nodeId: c.nodeId })}
          />
        ))}
      </div>
      {clash.length > 0 && <p className="px-4 text-[11.5px] text-[#d9a73b]">这里你后来改过，确认会换成 AI 的版本</p>}
      <div className="flex gap-1.5 px-3">
        <CdsButton size="xs" variant="primary" data-sound="UI_Bit_Select" disabled={allGone} onClick={() => settle(true)}>
          确认修改
        </CdsButton>
        <CdsButton size="xs" variant="ghost" onClick={() => settle(false)}>
          驳回
        </CdsButton>
      </div>
    </div>
  )
}

// 卡片出现时滑入，确认或驳回后收起，下面的内容跟着补上
function CardMotion({ children }: { children: ReactNode }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, scale: 0.97 }}
      transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
      className="shrink-0 overflow-hidden"
    >
      {children}
    </motion.div>
  )
}

const inputCls = 'w-full resize-none rounded-md bg-[var(--cds-fill-secondary)] px-2 py-1.5 text-[12.5px] leading-relaxed outline-none placeholder:text-[var(--cds-text-muted)]'

// 刚驳回的一条：可以顺手告诉 AI 为什么
function RejectNote({ p, onDone }: { p: Proposal; onDone: () => void }) {
  const api = window.electronAPI!.review
  const [note, setNote] = useState('')
  return (
    <input
      autoFocus
      value={note}
      className={inputCls}
      placeholder="已驳回，想告诉 AI 为什么就写一句"
      onChange={(e) => setNote(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && note.trim()) {
          void api.note(EPISODE_ID, p.id, note.trim())
          onDone()
        } else if (e.key === 'Escape') onDone()
      }}
    />
  )
}

// 属性面板里的「审批」页：待确认的修改，下面给 AI 派活
export function ReviewPanel({ review }: { review: ReviewFile }) {
  const api = window.electronAPI?.review
  const [text, setText] = useState('')
  const open = [...review.proposals].filter((p) => p.status === 'open').sort((a, b) => a.createdAt - b.createdAt)
  const tasks = review.tasks.filter((t) => t.status === 'open')

  // 刚被驳回（没有一处接受）的那条，给一次写原因的机会
  const [seen, setSeen] = useState<string[] | null>(null)
  const [noteFor, setNoteFor] = useState<string | null>(null)
  useEffect(() => {
    const ids = review.proposals.filter((p) => p.status === 'open').map((p) => p.id)
    if (seen) {
      const gone = seen.find((id) => !ids.includes(id))
      const p = review.proposals.find((x) => x.id === gone)
      if (p && p.changes.every((c) => c.decision === 'rejected')) setNoteFor(p.id)
    }
    setSeen(ids)
  }, [review])
  const rejected = review.proposals.find((p) => p.id === noteFor && p.status === 'closed')

  if (!api) return null
  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2.5">
        {rejected && <RejectNote key={rejected.id} p={rejected} onDone={() => setNoteFor(null)} />}
        <AnimatePresence initial={false}>
          {open.map((p) => (
            <CardMotion key={p.id}>
              <ProposalCard p={p} />
            </CardMotion>
          ))}
        </AnimatePresence>
        {!open.length && !rejected && <p className="ba-fade-in py-6 text-center text-[12px] text-[var(--cds-text-muted)]">没有要确认的修改</p>}
        {tasks.map((t) => (
          <div key={t.id} className="group flex items-start gap-1 rounded-md px-2 py-1 text-[12px] text-[var(--cds-text-secondary)]">
            <span className="min-w-0 flex-1 whitespace-pre-line">AI 待办：{t.text}</span>
            <button type="button" title="取消这条任务" className="text-[var(--cds-text-muted)] opacity-0 group-hover:opacity-100" onClick={() => void api.closeTask(EPISODE_ID, t.id)}>
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5 border-t border-[var(--cds-border)] p-2.5">
        <textarea value={text} rows={2} className={inputCls} placeholder="给 AI 派活，比如：给 l12 到 l15 加点动作" onChange={(e) => setText(e.target.value)} />
        <CdsButton
          size="xs"
          variant="ghost"
          className="self-end"
          disabled={!text.trim()}
          onClick={() => {
            void api.createTask(EPISODE_ID, text.trim())
            setText('')
          }}
        >
          派给 AI
        </CdsButton>
      </div>
    </div>
  )
}

// 选中的节点有待确认的修改时，属性最上面直接显示这几处
export function NodeReview({ nodeId }: { nodeId: string }) {
  const review = useReview()
  const related = (p: Proposal): ((c: ReviewChange) => boolean) => {
    const adds = new Map(p.changes.filter((c) => c.kind === 'add').map((c) => [c.nodeId, c]))
    const ids = new Set<string | null>([nodeId])
    let next = p.changes.find((c) => c.nodeId === nodeId)?.after?.next
    while (next && adds.has(next) && !ids.has(next)) {
      ids.add(next)
      next = adds.get(next)!.after?.next
    }
    return (c) => ids.has(c.nodeId)
  }
  const open = review.proposals.filter((p) => p.status === 'open' && p.changes.some((c) => c.nodeId === nodeId))
  return (
    <AnimatePresence initial={false}>
      {open.map((p) => (
        <CardMotion key={p.id}>
          <ProposalCard p={p} only={related(p)} />
        </CardMotion>
      ))}
    </AnimatePresence>
  )
}
