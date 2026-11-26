import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, GripVertical, Heart, MessageSquare, MessageSquareReply, Pause, Play, Plus, Trash2, UserRound, X } from 'lucide-react'
import { SegmentedControl } from '../ui/SegmentedControl'
import { Tag } from '../episode/nodeMeta'
import { ASSET_MIME } from '../episode/useApplyAsset'
import { assetUrl, getBgm, getBgmLabel, getCharUses, getManifest } from '../assets/manifest'
import { bgmName } from '../assets/labels'
import type { BrowserKind } from '../panels/AssetBrowser'
import { castOf, type MomoChat, type MomoChatItem, type MomoKind, type MomoMessage } from '../../../shared/momotalk'
import { fullName, getStickers, portraitUrl, shortName, stickerUrl } from './momoAssets'

// MomoTalk 的几块面板，样式照工作台：对话列表、消息列表（像节点）、消息属性（像节点属性）、对话脚本（像剧情脚本）

export const SENSEI = '__sensei__'
export const ROW_MIME = 'application/x-momo-row'

export const KIND_META: Record<MomoKind, { label: string; color: string; icon: typeof MessageSquare }> = {
  student: { label: '学生', color: '#8fa3b8', icon: MessageSquare },
  sensei: { label: '老师', color: '#4a8acb', icon: MessageSquare },
  reply: { label: '回复选项', color: '#2799e6', icon: MessageSquareReply },
  favor: { label: '卡片', color: '#fd8da2', icon: Heart }
}

export const inputCls =
  'w-full rounded-lg bg-[var(--cds-fill-secondary)] px-2.5 py-1.5 text-[13px] text-[var(--cds-text-primary)] outline-none transition-shadow focus:shadow-[0_0_0_1.5px_var(--cds-clay)] placeholder:text-[var(--cds-text-muted)]'

export type AssetDrop = { kind: BrowserKind; id: string }
export function readDrop(e: React.DragEvent): AssetDrop | null {
  try {
    const raw = e.dataTransfer.getData(ASSET_MIME)
    return raw ? (JSON.parse(raw) as AssetDrop) : null
  } catch {
    return null
  }
}

export function Thumb({ id, size = 28 }: { id: string | null | undefined; size?: number }) {
  if (id === SENSEI)
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded-full bg-[#4a8acb] font-bold text-white"
        style={{ width: size, height: size, fontSize: size * 0.45 }}
      >
        师
      </span>
    )
  const url = portraitUrl(id)
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--cds-fill-secondary)]"
      style={{ width: size, height: size }}
    >
      {url ? (
        <img src={url} alt="" className="size-full object-cover object-[50%_30%]" draggable={false} />
      ) : (
        <UserRound size={size * 0.55} className="text-[var(--cds-text-muted)]" />
      )}
    </span>
  )
}

const nameOf = (id: string): string => (id === SENSEI ? '老师' : fullName(id))

// 选人：没输入时先列出这段对话里的人，再列常用角色；输入就搜全部
export function CharacterPicker({
  quick = [],
  current,
  onPick,
  onClose
}: {
  quick?: string[]
  current?: string
  onPick: (id: string) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const down = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [onClose])
  const all = useMemo(() => [...(getManifest()?.characters ?? [])].sort((a, b) => getCharUses(b.id) - getCharUses(a.id)), [])
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (s) return all.filter((c) => c.name_cn.toLowerCase().includes(s) || c.id.toLowerCase().includes(s) || c.name_jp.includes(q.trim())).map((c) => c.id)
    return [...quick, ...all.map((c) => c.id).filter((id) => !quick.includes(id))]
  }, [q, all, quick])
  return (
    <div
      ref={ref}
      className="ba-fade-in flex flex-col gap-2 rounded-xl border border-[var(--cds-border)] bg-[var(--cds-surface-popover)] p-2 shadow-[var(--cds-shadow-popover)]"
    >
      <div className="flex items-center gap-1">
        <input
          autoFocus
          className={inputCls}
          placeholder="搜索"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onClose()}
        />
        <button className="ba-press rounded-md p-1 text-[var(--cds-text-muted)] hover:bg-[var(--cds-fill-ghost-hover)]" onClick={onClose}>
          <X size={13} />
        </button>
      </div>
      <div className="flex max-h-64 flex-col gap-0.5 overflow-auto">
        {list.slice(0, 80).map((id, i) => (
          <button
            key={id}
            className={`ba-press flex items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[12.5px] text-[var(--cds-text-primary)] hover:bg-[var(--cds-fill-ghost-hover)] ${
              id === current ? 'bg-[var(--cds-fill-secondary)]' : ''
            } ${!q && quick.length > 0 && i === quick.length - 1 ? 'mb-1 border-b border-[var(--cds-border)] pb-1.5' : ''}`}
            onClick={() => onPick(id)}
          >
            <Thumb id={id} size={24} />
            <span className="min-w-0 flex-1 truncate">{nameOf(id)}</span>
            {id !== SENSEI && (
              <span className="shrink-0 text-[10.5px] text-[var(--cds-text-muted)]">{getManifest()?.characters.find((c) => c.id === id)?.school ?? ''}</span>
            )}
          </button>
        ))}
        {!list.length && <div className="p-3 text-center text-[12px] text-[var(--cds-text-muted)]">没找到</div>}
      </div>
    </div>
  )
}

// ───── 左上：对话列表 ─────

export function ChatList({
  items,
  currentId,
  chat,
  creating,
  onOpen,
  onCreate,
  onCancelCreate,
  onRemove
}: {
  items: MomoChatItem[]
  currentId: string | null
  chat: MomoChat | null
  creating: boolean
  onOpen: (id: string) => void
  onCreate: (student: string) => void
  onCancelCreate: () => void
  onRemove: (id: string) => void
}) {
  return (
    <div className="flex flex-col gap-0.5 p-2">
      {creating && <CharacterPicker onClose={onCancelCreate} onPick={onCreate} />}
      {items.map((it) => {
        const cur = it.id === currentId ? chat : null
        return (
          <div
            key={it.id}
            onClick={() => onOpen(it.id)}
            className={`group flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 ${
              cur ? 'bg-[var(--cds-fill-brand-subtle)] shadow-[inset_0_0_0_1px_var(--cds-clay)]' : 'hover:bg-[var(--cds-fill-ghost-hover)]'
            }`}
          >
            <Thumb id={cur ? cur.student : it.student} size={30} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[var(--cds-text-primary)]">{cur ? cur.title : it.title}</div>
              <div className="truncate text-[11px] text-[var(--cds-text-muted)]">
                {fullName(cur ? cur.student : it.student)} · {cur ? cur.messages.length : it.count} 条
              </div>
            </div>
            <button
              title="删除"
              onClick={(e) => {
                e.stopPropagation()
                onRemove(it.id)
              }}
              className="ba-press flex size-6 items-center justify-center rounded-md text-[var(--cds-text-muted)] opacity-0 hover:bg-[var(--cds-fill-ghost-hover)] hover:text-[var(--cds-text-primary)] group-hover:opacity-100"
            >
              <Trash2 size={13} />
            </button>
          </div>
        )
      })}
      {!items.length && !creating && <div className="p-4 text-center text-[12px] text-[var(--cds-text-muted)]">没有对话</div>}
    </div>
  )
}

// ───── 中上：消息列表 ─────

function summary(chat: MomoChat, m: MomoMessage): { title: string; body: string; tags: string[]; who: string } {
  const speaker = m.speaker || chat.student
  const tags: string[] = []
  if (m.bgm !== undefined) tags.push(m.bgm ? `BGM ${bgmName(m.bgm)}` : '停止 BGM')
  if (m.kind === 'reply') {
    const opts = m.options ?? []
    return { title: '回复选项', body: opts.map((o, i) => `${i === (m.pick ?? 0) ? '● ' : '○ '}${o}`).join('\n'), tags, who: SENSEI }
  }
  if (m.kind === 'favor') return { title: m.title?.trim() || '羁绊剧情', body: m.text?.trim() || `前往${shortName(speaker)}的羁绊剧情`, tags, who: speaker }
  const who = m.kind === 'sensei' ? SENSEI : speaker
  return { title: m.kind === 'sensei' ? '老师' : shortName(speaker), body: m.sticker ? '' : (m.text ?? ''), tags, who }
}

function MessageRow({
  chat,
  msg,
  index,
  selected,
  dropAbove,
  words,
  onSelect,
  onDragTo,
  onAsset
}: {
  chat: MomoChat
  msg: MomoMessage
  index: number
  selected: boolean
  dropAbove: boolean
  words: string[]
  onSelect: () => void
  onDragTo: (e: React.DragEvent, el: HTMLElement) => void
  onAsset: (a: AssetDrop) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  const meta = KIND_META[msg.kind]
  const Icon = meta.icon
  const s = summary(chat, msg)
  return (
    <div
      ref={ref}
      role="button"
      draggable={!words.length}
      onDragStart={(e) => {
        e.dataTransfer.setData(ROW_MIME, msg.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(ROW_MIME)) {
          e.preventDefault()
          onDragTo(e, e.currentTarget)
        } else if (e.dataTransfer.types.includes(ASSET_MIME)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes(ROW_MIME)) {
          e.preventDefault()
          onDragTo(e, e.currentTarget)
          return
        }
        const a = readDrop(e)
        if (!a) return
        e.preventDefault()
        onAsset(a)
      }}
      onClick={onSelect}
      className={`group relative flex w-full cursor-pointer scroll-mt-12 gap-2 rounded-lg px-2 py-2 text-left transition-[background-color,box-shadow] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
        selected ? 'bg-[var(--cds-fill-brand-subtle)] shadow-[inset_0_0_0_1px_var(--cds-clay)]' : 'hover:bg-[var(--cds-fill-ghost-hover)]'
      }`}
    >
      {dropAbove && <span className="pointer-events-none absolute inset-x-2 -top-px h-0.5 rounded bg-[var(--cds-clay)]" />}
      <GripVertical size={13} className="mt-0.5 shrink-0 cursor-grab text-[var(--cds-text-muted)] opacity-0 group-hover:opacity-100" />
      <span className="w-5 shrink-0 pt-px text-right font-mono text-[11px] text-[var(--cds-text-muted)]">{index + 1}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span style={{ color: meta.color }}>
            <Icon size={12} />
          </span>
          <Thumb id={s.who} size={16} />
          <span className="text-xs font-semibold">
            <Highlight text={s.title} words={words} />
          </span>
          <span className="font-mono text-[10.5px] text-[var(--cds-text-muted)]">{msg.id}</span>
        </span>
        {s.body && (
          <span className="mt-0.5 block whitespace-pre-line text-[13px] leading-relaxed">
            <Highlight text={s.body} words={words} />
          </span>
        )}
        {msg.sticker && (msg.kind === 'student' || msg.kind === 'sensei') && (
          <img src={stickerUrl(msg.sticker)} alt="" draggable={false} className="mt-1 size-12 rounded-md bg-[var(--cds-fill-secondary)] object-contain p-0.5" />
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

export function MessageList({
  chat,
  selId,
  onSelect,
  onMove,
  onAsset,
  footer
}: {
  chat: MomoChat
  selId: string | null
  onSelect: (id: string) => void
  onMove: (id: string, to: number) => void
  onAsset: (a: AssetDrop, i: number) => void
  footer: ReactNode
}) {
  const [query, setQuery] = useState('')
  const [dropAt, setDropAt] = useState<number | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const words = useMemo(() => query.trim().toLowerCase().split(/\s+/).filter(Boolean), [query])
  const hit = (m: MomoMessage): boolean => {
    if (!words.length) return true
    const s = summary(chat, m)
    const hay = [m.id, s.title, s.body, ...s.tags, ...(m.kind === 'student' ? [fullName(m.speaker || chat.student)] : [])].join('\n').toLowerCase()
    return words.every((w) => hay.includes(w))
  }
  const shown = chat.messages.map((m, i) => ({ m, i })).filter(({ m }) => hit(m))

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'f') return
      const el = e.target as HTMLElement | null
      if (el !== searchRef.current && el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) return
      e.preventDefault()
      searchRef.current?.focus()
      searchRef.current?.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-auto" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropAt(null)}>
        <div className="sticky top-0 z-10 bg-[var(--cds-surface-2)] px-2 pb-1.5 pt-2">
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('')
                e.currentTarget.blur()
              }
            }}
            placeholder="搜消息、角色、编号（⌘F）"
            className="h-7 w-full rounded-md bg-[var(--cds-fill-secondary)] px-2 text-[12px] text-[var(--cds-text-primary)] outline-none placeholder:text-[var(--cds-text-muted)]"
          />
        </div>
        <div className="flex flex-col gap-0.5 p-2">
          {shown.map(({ m, i }) => (
            <MessageRow
              key={m.id}
              chat={chat}
              msg={m}
              index={i}
              selected={m.id === selId}
              dropAbove={!words.length && dropAt === i}
              words={words}
              onSelect={() => onSelect(m.id)}
              onAsset={(a) => onAsset(a, i)}
              onDragTo={(e, el) => {
                if (words.length) return
                const r = el.getBoundingClientRect()
                const at = e.clientY < r.top + r.height / 2 ? i : i + 1
                if (e.type !== 'drop') return setDropAt(at)
                setDropAt(null)
                const id = e.dataTransfer.getData(ROW_MIME)
                if (id) onMove(id, at)
              }}
            />
          ))}
          {!words.length && dropAt === chat.messages.length && <span className="mx-2 h-0.5 rounded bg-[var(--cds-clay)]" />}
          {words.length > 0 && !shown.length && <div className="px-3 py-6 text-center text-[12px] text-[var(--cds-text-muted)]">没有找到</div>}
        </div>
      </div>
      {footer}
    </div>
  )
}

// 消息列表底部的输入框：点头像选谁说（⌘1~9 也行），回车发出去接着写，Shift+回车换行
export function Composer({ chat, onSend, onAddCast }: { chat: MomoChat; onSend: (speaker: string, text: string) => void; onAddCast: (id: string) => void }) {
  const people = [...castOf(chat), SENSEI]
  const [who, setWho] = useState(chat.student)
  const [text, setText] = useState('')
  const [adding, setAdding] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const current = people.includes(who) ? who : chat.student
  const choose = (id: string): void => {
    setWho(id)
    input.current?.focus()
  }
  const send = (): void => {
    if (!text.trim()) return
    onSend(current, text.trim())
    setText('')
  }
  return (
    <div className="relative flex shrink-0 flex-col gap-1.5 border-t border-[var(--cds-border)] p-2">
      {adding && (
        <div className="absolute bottom-full left-2 z-30 mb-1 w-64">
          <CharacterPicker
            onClose={() => setAdding(false)}
            onPick={(id) => {
              onAddCast(id)
              setAdding(false)
              choose(id)
            }}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {people.map((id, i) => (
          <button
            key={id}
            title={`${nameOf(id)}${i < 9 ? `  ⌘${i + 1}` : ''}`}
            onClick={() => choose(id)}
            className={`ba-press flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-[12px] transition-colors ${
              current === id
                ? 'bg-[var(--cds-clay)] text-white'
                : 'bg-[var(--cds-fill-secondary)] text-[var(--cds-text-secondary)] hover:text-[var(--cds-text-primary)]'
            }`}
          >
            <Thumb id={id} size={20} />
            {id === SENSEI ? '老师' : shortName(id)}
          </button>
        ))}
        <button
          title="加人"
          onClick={() => setAdding((v) => !v)}
          className="ba-press flex size-6 items-center justify-center rounded-full text-[var(--cds-text-muted)] hover:bg-[var(--cds-fill-ghost-hover)] hover:text-[var(--cds-text-primary)]"
        >
          <Plus size={14} />
        </button>
      </div>
      <textarea
        ref={input}
        rows={2}
        value={text}
        placeholder={current === SENSEI ? '老师' : shortName(current)}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
            const id = people[Number(e.key) - 1]
            if (id) {
              e.preventDefault()
              setWho(id)
            }
            return
          }
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            send()
          }
        }}
        className={`${inputCls} resize-none leading-relaxed`}
      />
    </div>
  )
}

// ───── 消息属性 ─────

const ctrlCls =
  'h-8 rounded-lg bg-[var(--cds-fill-secondary)] px-2.5 text-[13px] text-[var(--cds-text-primary)] outline-none transition-shadow focus:shadow-[0_0_0_1.5px_var(--cds-clay)] placeholder:text-[var(--cds-text-muted)]'

// 一行里的「标签 + 控件」，面板宽时并排，窄了自动换行
function Inline({ label, children, grow }: { label: string; children: ReactNode; grow?: boolean }) {
  return (
    <div className={`flex min-w-0 items-center gap-2 ${grow ? 'flex-1' : ''}`}>
      <span className="shrink-0 text-[11px] font-medium text-[var(--cds-text-secondary)]">{label}</span>
      {children}
    </div>
  )
}

const KEEP = '__keep__'
const STOP = '__stop__'

function BgmPicker({ value, onChange }: { value: string | null | undefined; onChange: (v: string | null | undefined) => void }) {
  const [listening, setListening] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  const stop = (): void => {
    audio.current?.pause()
    audio.current = null
    setListening(false)
  }
  useEffect(() => stop, [value])
  const list = useMemo(() => [...(getManifest()?.bgm ?? [])].sort((a, b) => (getBgmLabel(b.id)?.uses ?? 0) - (getBgmLabel(a.id)?.uses ?? 0)), [])
  const v = value === undefined ? KEEP : value === null ? STOP : value
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <select
        value={v}
        onChange={(e) => onChange(e.target.value === KEEP ? undefined : e.target.value === STOP ? null : e.target.value)}
        className={`${ctrlCls} w-full min-w-32 max-w-72`}
      >
        <option value={KEEP}>不变</option>
        <option value={STOP}>停止</option>
        {list.map((b) => (
          <option key={b.id} value={b.id}>
            {bgmName(b.id)}
          </option>
        ))}
      </select>
      <button
        data-sound=""
        title="试听"
        disabled={!value}
        onClick={() => {
          if (listening) return stop()
          const b = value ? getBgm(value) : undefined
          if (!b) return
          const a = new Audio(assetUrl(b.path))
          a.volume = 0.6
          void a.play().catch(() => undefined)
          audio.current = a
          setListening(true)
        }}
        className="ba-press flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--cds-fill-secondary)] text-[var(--cds-text-secondary)] hover:text-[var(--cds-clay)] disabled:opacity-30"
      >
        {listening ? <Pause size={13} /> : <Play size={13} />}
      </button>
    </div>
  )
}

function StickerGrid({ value, onPick }: { value?: string | null; onPick: (f: string) => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => ref.current?.scrollIntoView({ block: 'nearest' }), [])
  return (
    <div
      className="grid max-h-56 gap-1 overflow-auto rounded-lg bg-[var(--cds-fill-secondary)] p-1.5"
      style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(52px, 1fr))' }}
    >
      {getStickers().map((f) => (
        <button
          key={f}
          ref={f === value ? ref : undefined}
          onClick={() => onPick(f)}
          className={`ba-press aspect-square rounded-md p-0.5 ${f === value ? 'bg-[var(--cds-fill-brand-subtle)] shadow-[inset_0_0_0_1.5px_var(--cds-clay)]' : 'hover:bg-[var(--cds-fill-ghost-hover)]'}`}
        >
          <img src={stickerUrl(f)} alt="" loading="lazy" draggable={false} className="size-full object-contain" />
        </button>
      ))}
    </div>
  )
}

// 点开选人的按钮，弹出的列表挂在按钮下面
function PersonSelect({ id, quick, onPick }: { id: string; quick?: string[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} className={`${ctrlCls} ba-press flex w-48 items-center gap-2 pl-1.5 text-left`}>
        <Thumb id={id} size={22} />
        <span className="min-w-0 flex-1 truncate">{nameOf(id)}</span>
        <ChevronDown size={14} className="shrink-0 text-[var(--cds-text-muted)]" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-64">
          <CharacterPicker
            quick={quick}
            current={id}
            onClose={() => setOpen(false)}
            onPick={(x) => {
              setOpen(false)
              onPick(x)
            }}
          />
        </div>
      )}
    </div>
  )
}

const iconBtn =
  'ba-press flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--cds-text-muted)] hover:bg-[var(--cds-fill-ghost-hover)] hover:text-[var(--cds-text-primary)] disabled:opacity-30'

export function MessageProps({
  chat,
  msg,
  index,
  focus,
  onChange,
  onChat
}: {
  chat: MomoChat
  msg: MomoMessage | undefined
  index: number
  focus: boolean
  onChange: (m: MomoMessage) => void
  onChat: (c: MomoChat) => void
}) {
  const [stickerMode, setStickerMode] = useState(false)
  useEffect(() => setStickerMode(!!msg?.sticker), [msg?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // 没选中消息时改这段对话本身
  if (!msg)
    return (
      <div className="flex flex-col gap-3 p-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Inline label="标题" grow>
            <input className={`${ctrlCls} w-full min-w-40`} value={chat.title} onChange={(e) => onChat({ ...chat, title: e.target.value })} />
          </Inline>
          <Inline label="学生">
            <PersonSelect
              id={chat.student}
              onPick={(id) => onChat({ ...chat, student: id, messages: chat.messages.map((m) => (m.speaker === id ? { ...m, speaker: null } : m)) })}
            />
          </Inline>
        </div>
      </div>
    )

  const meta = KIND_META[msg.kind]
  const Icon = meta.icon
  const speaker = msg.speaker || chat.student
  const chatty = msg.kind === 'student' || msg.kind === 'sensei'
  const opts = msg.options ?? []
  const setOpt = (i: number, v: string): void => onChange({ ...msg, options: opts.map((o, j) => (j === i ? v : o)) })
  const setBgm = (v: string | null | undefined): void => {
    const next = { ...msg, bgm: v }
    if (v === undefined) delete next.bgm
    onChange(next)
  }
  // 选老师就变成老师的消息，选别人就是学生的消息
  const pickSpeaker = (id: string): void => {
    if (id === SENSEI) {
      const next: MomoMessage = { ...msg, kind: 'sensei' }
      delete next.speaker
      onChange(next)
    } else onChange({ ...msg, kind: 'student', speaker: id === chat.student ? null : id })
  }

  return (
    <div key={msg.id} className="flex flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span
          className="flex size-6 shrink-0 items-center justify-center rounded-md"
          style={{ background: `${meta.color}26`, color: meta.color }}
          title={`#${index + 1} · ${msg.id}`}
        >
          <Icon size={14} />
        </span>
        {chatty && (
          <>
            <Inline label="说话人">
              <PersonSelect id={msg.kind === 'sensei' ? SENSEI : speaker} quick={[...castOf(chat), SENSEI]} onPick={pickSpeaker} />
            </Inline>
            <Inline label="内容">
              <SegmentedControl
                size="sm"
                useFramerMotion={false}
                className="w-[116px] !h-8"
                tabs={[
                  { id: 'text', label: '文字' },
                  { id: 'sticker', label: '贴纸' }
                ]}
                value={stickerMode ? 'sticker' : 'text'}
                onChange={(v) => {
                  setStickerMode(v === 'sticker')
                  if (v === 'text' && msg.sticker) onChange({ ...msg, sticker: null })
                }}
              />
            </Inline>
          </>
        )}
        {msg.kind === 'favor' && (
          <Inline label="角色">
            <PersonSelect id={speaker} quick={castOf(chat)} onPick={(id) => onChange({ ...msg, speaker: id === chat.student ? null : id })} />
          </Inline>
        )}
        <Inline label="BGM" grow>
          <BgmPicker value={msg.bgm} onChange={setBgm} />
        </Inline>
      </div>

      {chatty &&
        (stickerMode ? (
          <StickerGrid value={msg.sticker} onPick={(f) => onChange({ ...msg, sticker: f })} />
        ) : (
          <textarea
            autoFocus={focus}
            rows={3}
            value={msg.text ?? ''}
            onChange={(e) => onChange({ ...msg, text: e.target.value })}
            className={`${inputCls} resize-none leading-relaxed`}
          />
        ))}

      {msg.kind === 'reply' && (
        <div className="flex flex-col gap-1.5">
          {opts.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" checked={(msg.pick ?? 0) === i} onChange={() => onChange({ ...msg, pick: i })} className="accent-[var(--cds-clay)]" />
              <input
                autoFocus={focus && i === 0}
                className={`${ctrlCls} min-w-0 flex-1`}
                placeholder={`选项 ${i + 1}`}
                value={o}
                onChange={(e) => setOpt(i, e.target.value)}
              />
              <button
                title="删除"
                disabled={opts.length <= 1}
                onClick={() => {
                  const options = opts.filter((_, j) => j !== i)
                  onChange({ ...msg, options, pick: Math.min(msg.pick ?? 0, options.length - 1) })
                }}
                className={iconBtn}
              >
                <X size={13} />
              </button>
            </div>
          ))}
          {opts.length < 4 && (
            <button
              onClick={() => onChange({ ...msg, options: [...opts, ''] })}
              className="ba-press flex items-center gap-1 self-start rounded-md px-2 py-1 text-[12px] text-[var(--cds-text-secondary)] hover:bg-[var(--cds-fill-ghost-hover)]"
            >
              <Plus size={13} />
              加一个选项
            </button>
          )}
        </div>
      )}

      {msg.kind === 'favor' && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Inline label="标题" grow>
            <input
              autoFocus={focus}
              className={`${ctrlCls} w-full min-w-32`}
              placeholder="羁绊剧情"
              value={msg.title ?? ''}
              onChange={(e) => onChange({ ...msg, title: e.target.value })}
            />
          </Inline>
          <Inline label="按钮" grow>
            <input
              className={`${ctrlCls} w-full min-w-32`}
              placeholder={`前往${shortName(speaker)}的羁绊剧情`}
              value={msg.text ?? ''}
              onChange={(e) => onChange({ ...msg, text: e.target.value })}
            />
          </Inline>
        </div>
      )}
    </div>
  )
}

// ───── 左下：对话脚本（JSON 原文，可直接改，合法时实时生效） ─────

const LINE_H = 18
const PAD = 12
const KINDS = new Set(['student', 'sensei', 'reply', 'favor'])

function parseChat(text: string): { chat?: MomoChat; error?: string } {
  try {
    const c = JSON.parse(text) as MomoChat
    if (!c || typeof c !== 'object' || typeof c.student !== 'string' || !Array.isArray(c.messages)) return { error: '缺少 student 或 messages' }
    const ids = new Set<string>()
    for (const m of c.messages) {
      if (!m || typeof m.id !== 'string' || !m.id) return { error: '有消息没写 id' }
      if (ids.has(m.id)) return { error: `id 重复：${m.id}` }
      ids.add(m.id)
      if (!KINDS.has(m.kind)) return { error: `${m.id} 的 kind 不对` }
    }
    return { chat: { ...c, title: typeof c.title === 'string' ? c.title : '' } }
  } catch (e) {
    return { error: (e as Error).message }
  }
}

function messageRanges(text: string): Map<string, [number, number]> {
  const lines = text.split('\n')
  const out = new Map<string, [number, number]>()
  lines.forEach((line, i) => {
    const m = /^(\s*)"id":\s*"([^"]+)"/.exec(line)
    if (!m) return
    const indent = m[1].length - 2
    if (indent < 0) return
    const open = ' '.repeat(indent) + '{'
    const close = new RegExp(`^ {${indent}}\\},?\\s*$`)
    let start = i
    while (start > 0 && lines[start] !== open) start--
    let end = i
    while (end < lines.length - 1 && !close.test(lines[end])) end++
    if (lines[start] === open) out.set(m[2], [start, end])
  })
  return out
}

export function ChatJson({
  chat,
  selId,
  onSelect,
  onReplace
}: {
  chat: MomoChat
  selId: string | null
  onSelect: (id: string) => void
  onReplace: (c: MomoChat) => void
}) {
  const formatted = useMemo(() => JSON.stringify(chat, null, 2), [chat])
  const [draft, setDraft] = useState(formatted)
  const [error, setError] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const [scrollTop, setScrollTop] = useState(0)
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!focused && !error) setDraft(formatted)
  }, [formatted, focused, error])

  const ranges = useMemo(() => messageRanges(draft), [draft])
  const range = selId ? ranges.get(selId) : undefined

  useEffect(() => {
    const el = ref.current
    if (!el || focused || !range) return
    el.scrollTop = Math.max(0, range[0] * LINE_H - LINE_H * 2)
  }, [selId, range?.[0]]) // eslint-disable-line react-hooks/exhaustive-deps

  const syncCaret = (): void => {
    const el = ref.current
    if (!el) return
    const line = el.value.slice(0, el.selectionStart).split('\n').length - 1
    for (const [id, [s, e]] of ranges) {
      if (line >= s && line <= e) {
        if (id !== selId) onSelect(id)
        return
      }
    }
  }

  return (
    <div className="relative flex h-full flex-col">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {range && (
          <div
            className="pointer-events-none absolute inset-x-0 border-l-2 border-[var(--cds-clay)] bg-[var(--cds-fill-brand-subtle)]"
            style={{ top: PAD + range[0] * LINE_H - scrollTop, height: (range[1] - range[0] + 1) * LINE_H }}
          />
        )}
        <textarea
          ref={ref}
          value={draft}
          wrap="off"
          spellCheck={false}
          onChange={(e) => {
            setDraft(e.target.value)
            const r = parseChat(e.target.value)
            setError(r.error ?? null)
            if (r.chat) onReplace(r.chat)
          }}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onClick={syncCaret}
          onKeyUp={syncCaret}
          className="relative h-full w-full resize-none whitespace-pre bg-transparent font-mono text-[11.5px] text-[var(--cds-text-secondary)] outline-none"
          style={{ lineHeight: `${LINE_H}px`, padding: PAD }}
        />
      </div>
      {error && (
        <div className="shrink-0 border-t border-[var(--cds-border)] px-3 py-1.5 text-[11px] text-[var(--cds-fill-danger)]">格式不对，暂不生效：{error}</div>
      )}
    </div>
  )
}
