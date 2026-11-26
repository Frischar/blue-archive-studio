import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, Search } from 'lucide-react'
import { SegmentedControl } from '../ui/SegmentedControl'
import { assetUrl, getBgLabel, getBgmLabel, getCharUses, getManifest } from '../assets/manifest'
import { EMO_CN } from '../assets/labels'
import { ASSET_MIME, useApplyAsset, type AssetKind, type AssetRef } from '../episode/useApplyAsset'

const LIMIT = 160

// 素材种类：工作台用前四种；MomoTalk 另有聊天贴纸（emoticons/ClanChat_Emoji_*_Jp.png）
export type BrowserKind = AssetKind | 'sticker'
const DEFAULT_KINDS: { id: BrowserKind; label: string }[] = [
  { id: 'background', label: '背景' },
  { id: 'character', label: '角色' },
  { id: 'bgm', label: 'BGM' },
  { id: 'emoticon', label: '气泡' }
]

interface Item {
  id: string
  label: string
  sub?: string
  thumb?: string
  audio?: string
  text: string
  uses: number
}

const QUICK: Partial<Record<AssetKind, string[]>> = {
  background: ['教室', '办公室', '走廊', '街道', '海边', '房间', '夜晚', '黄昏', '阿比多斯', '千禧', '格赫娜', '圣三一', '百鬼夜行', '剧情插画'],
  bgm: ['日常', '对策委员会', '战斗', '夏天', '最终篇'],
  character: ['阿比多斯', '千禧', '格赫娜', '圣三一', '百鬼夜行', '山海经', '红冬', '泳装']
}

// 同一个地方的不同译名（官方剧情的台湾译名、玩家常用叫法）统一成游戏数据里的叫法再比
const ALIASES: [RegExp, string][] = [
  [/阿拜多斯|阿比斯多/g, '阿比多斯'],
  [/千年|千禧年/g, '千禧'],
  [/格黑娜|格赫纳|歌赫娜/g, '格赫娜'],
  [/三一/g, '圣三一'],
  [/圣圣三一/g, '圣三一'],
  [/十字神名|十字神明/g, '神名十文字'],
  [/高地人/g, '海兰德'],
  [/格马特里亚/g, '数秘术'],
  [/夏莱|沙勒/g, '夏莱']
]
const normalize = (s: string): string => ALIASES.reduce((acc, [re, to]) => acc.replace(re, to), s.toLowerCase())


function itemsOf(kind: BrowserKind, stickers: string[]): Item[] {
  const m = getManifest()
  if (!m) return []
  const join = (...xs: (string | undefined)[]): string => normalize(xs.filter(Boolean).join(' '))
  switch (kind) {
    case 'sticker':
      return stickers.map((f) => ({ id: f, label: f.match(/\d+/)?.[0] ?? f, thumb: `emoticons/${f}`, text: f.toLowerCase(), uses: 0 }))
    case 'background':
      return m.backgrounds
        .map((b) => {
          const l = getBgLabel(b.id)
          const label = l?.cn || b.description || b.id
          return { id: b.id, label, sub: [b.id, ...(l?.stories.slice(0, 1) ?? [])].join(' · '), thumb: b.path, text: join(label, b.id, ...(l?.stories ?? [])), uses: l?.uses ?? 0 }
        })
        .sort((a, b) => b.uses - a.uses)
    case 'character':
      return m.characters
        .map((c) => ({ id: c.id, label: c.name_cn || c.id, sub: [c.school, c.id].filter(Boolean).join(' · '), text: join(c.name_cn, c.name_jp, c.school, c.id), uses: getCharUses(c.id) }))
        .sort((a, b) => b.uses - a.uses)
    case 'bgm':
      return m.bgm
        .map((b) => {
          const l = getBgmLabel(b.id)
          const label = b.description ? `${b.description}` : b.title && b.title !== b.id ? b.title : b.id
          const where = l?.stories.length ? `常用于：${l.stories.join('、')}` : undefined
          return { id: b.id, label, sub: [b.id, where].filter(Boolean).join(' · '), audio: b.path, text: join(label, b.title, b.id, ...(l?.stories ?? [])), uses: l?.uses ?? 0 }
        })
        .sort((a, b) => b.uses - a.uses)
    case 'emoticon':
      return m.emoticons
        .filter((e) => e.id.startsWith('Emoticon_'))
        .filter((e, i, all) => e.type === 'emoticon_anim' || !all.some((x, j) => j !== i && x.id === e.id && x.type === 'emoticon_anim'))
        .filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i)
        .map((e) => {
          const key = e.id.replace(/^Emoticon_/, '')
          const label = EMO_CN[key] ?? key
          return { id: e.id, label, sub: e.type === 'emoticon_anim' ? `官方动画 · ${key}` : key, text: join(label, key), uses: e.type === 'emoticon_anim' ? 1 : 0 }
        })
        .sort((a, b) => b.uses - a.uses)
  }
}

// 素材库：单击用在选中节点上，也可拖到节点或舞台（拖到舞台按位置决定站位）
// MomoTalk 用的时候传 kinds / onApply / stickers，单击和拖动都交给它处理
export function AssetBrowser({
  kinds = DEFAULT_KINDS,
  onApply,
  stickers = []
}: {
  kinds?: { id: BrowserKind; label: string }[]
  onApply?: (asset: { kind: BrowserKind; id: string }) => string
  stickers?: string[]
} = {}) {
  const [kind, setKind] = useState<BrowserKind>(kinds[0].id)
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const applyMain = useApplyAsset()
  const apply = (a: { kind: BrowserKind; id: string }): string => (onApply ? onApply(a) : applyMain(a as AssetRef))

  const all = useMemo(() => itemsOf(kind, stickers), [kind, stickers])
  const hits = useMemo(() => {
    const words = normalize(query.trim()).split(/\s+/).filter(Boolean)
    return words.length ? all.filter((x) => words.every((w) => x.text.includes(w))) : all
  }, [all, query])

  const [listening, setListening] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const listen = (id: string, path: string): void => {
    audioRef.current?.pause()
    audioRef.current = null
    if (listening === id) return setListening(null)
    const a = new Audio(assetUrl(path))
    a.volume = 0.6
    void a.play().catch(() => undefined)
    audioRef.current = a
    setListening(id)
  }
  useEffect(() => () => audioRef.current?.pause(), [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2200)
    return () => clearTimeout(t)
  }, [toast])

  const dragProps = (id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(ASSET_MIME, JSON.stringify({ kind, id }))
      e.dataTransfer.effectAllowed = 'copy'
    },
    onClick: () => setToast(apply({ kind, id })),
    title: onApply ? undefined : '单击用在选中的节点上，也可以拖到节点或预览上'
  })

  return (
    <div className="relative flex h-full flex-col">
      <div className="flex shrink-0 flex-col gap-2 p-2">
        <SegmentedControl
          size="sm"
          useFramerMotion={false}
          tabs={kinds}
          value={kind}
          onChange={(v) => setKind(v as BrowserKind)}
        />
        <label className="flex items-center gap-1.5 rounded-lg bg-[var(--cds-fill-secondary)] px-2.5 py-1.5">
          <Search size={13} className="shrink-0 text-[var(--cds-text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={onApply ? `搜索 ${all.length} 个` : `搜索 ${all.length} 个：中文、剧情标题、ID…`}
            className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-[var(--cds-text-muted)]"
          />
        </label>
        {kind !== 'sticker' && QUICK[kind] && (
          <div className="flex flex-wrap gap-1">
            {QUICK[kind]!.map((w) => (
              <button
                key={w}
                onClick={() => setQuery(query === w ? '' : w)}
                className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                  query === w ? 'bg-[var(--cds-clay)] text-white' : 'bg-[var(--cds-fill-secondary)] text-[var(--cds-text-secondary)] hover:text-[var(--cds-text-primary)]'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {kind === 'sticker' ? (
          <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))' }}>
            {hits.map((x) => (
              <div key={x.id} {...dragProps(x.id)} className="cursor-grab rounded-md p-1 hover:bg-[var(--cds-fill-ghost-hover)] active:cursor-grabbing">
                <img src={assetUrl(x.thumb!)} loading="lazy" draggable={false} alt="" className="aspect-square w-full object-contain" />
              </div>
            ))}
          </div>
        ) : kind === 'background' ? (
          <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))' }}>
            {hits.slice(0, LIMIT).map((x) => (
              <div key={x.id} {...dragProps(x.id)} className="cursor-grab overflow-hidden rounded-md bg-[var(--cds-surface-2)] active:cursor-grabbing">
                <img src={assetUrl(x.thumb!)} loading="lazy" draggable={false} alt="" className="aspect-[16/10] w-full object-cover" />
                <div className="truncate px-1.5 py-1 text-[10.5px] text-[var(--cds-text-secondary)]" title={x.sub}>
                  {x.label}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col">
            {hits.slice(0, LIMIT).map((x) => (
              <div
                key={x.id}
                {...dragProps(x.id)}
                className="flex cursor-grab items-baseline gap-2 rounded-md px-2 py-1.5 hover:bg-[var(--cds-fill-ghost-hover)] active:cursor-grabbing"
              >
                {x.audio && (
                  <button
                    data-sound=""
                    onClick={(e) => {
                      e.stopPropagation()
                      listen(x.id, x.audio!)
                    }}
                    title={listening === x.id ? '停止试听' : '试听'}
                    className="shrink-0 self-center text-[var(--cds-text-muted)] hover:text-[var(--cds-clay)]"
                  >
                    {listening === x.id ? <Pause size={13} /> : <Play size={13} />}
                  </button>
                )}
                <span className="shrink-0 truncate text-[12.5px] text-[var(--cds-text-primary)]">{x.label}</span>
                <span className="ml-auto truncate text-[10.5px] text-[var(--cds-text-muted)]" title={x.sub}>
                  {x.sub}
                </span>
              </div>
            ))}
          </div>
        )}
        {hits.length > LIMIT && (
          <div className="py-2 text-center text-[11px] text-[var(--cds-text-muted)]">还有 {hits.length - LIMIT} 个，搜索缩小范围</div>
        )}
        {!hits.length && <div className="py-6 text-center text-[12px] text-[var(--cds-text-muted)]">没有找到</div>}
      </div>

      {toast && (
        <div className="pointer-events-none absolute inset-x-2 bottom-2 rounded-lg bg-[var(--cds-surface-popover)] px-3 py-2 text-[12px] text-[var(--cds-text-primary)] shadow-[var(--cds-shadow-popover)]">
          {toast}
        </div>
      )}
    </div>
  )
}
