import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Play, Plus } from 'lucide-react'
import { CdsButton } from '../ui/CdsButton'
import { assetUrl, getBackground } from '../assets/manifest'
import type { EpisodeListItem } from '../../../shared/library'
import type { SyncStatus } from '../episode/useWorkspaceSync'
import { EPISODE_ID } from '../episode/useWorkspaceSync'
import { Theater } from './Theater'
import { AppDialog, DialogClose } from './AppDialog'

// 剧集列表：点卡片切集，▶ 从这一集连续放映，箭头调整顺序（存进 library.json）
export function EpisodeLibrary({ onClose, sync }: { onClose: () => void; sync: SyncStatus }) {
  const api = window.electronAPI?.workspace
  const [items, setItems] = useState<EpisodeListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [theater, setTheater] = useState<string[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [switching, setSwitching] = useState<string | null>(null)

  const syncRef = useRef(sync)
  syncRef.current = sync

  const reload = (): void => {
    void api
      ?.list()
      .then(setItems)
      .catch((e: Error) => setError(e.message))
  }
  useEffect(reload, [api])

  const open = async (id: string): Promise<void> => {
    if (!api || id === EPISODE_ID) return onClose()
    setSwitching(id)
    const t0 = Date.now()
    while (syncRef.current.kind === 'saving' && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 100))
    try {
      await api.open(id)
      window.location.reload()
    } catch (e) {
      setSwitching(null)
      setError((e as Error).message)
    }
  }

  const move = (i: number, d: number): void => {
    if (!items || !api) return
    const j = i + d
    if (j < 0 || j >= items.length) return
    const next = [...items]
    ;[next[i], next[j]] = [next[j], next[i]]
    setItems(next)
    void api.order(next.map((x) => x.id)).catch((e: Error) => setError(e.message))
  }

  const create = async (): Promise<void> => {
    if (!api) return
    try {
      // 集 ID 只是文件夹名，不用人起
      await api.create(`ep-${Date.now().toString(36)}`, newTitle.trim())
      setCreating(false)
      setNewTitle('')
      reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const playable = (items ?? []).filter((x) => !x.error && x.lines > 0)
  const playFrom = (id: string): void => {
    const ids = playable.map((x) => x.id)
    const at = ids.indexOf(id)
    if (at >= 0) setTheater(ids.slice(at))
  }

  if (theater) return <Theater ids={theater} onClose={() => setTheater(null)} />

  return (
    <AppDialog width={1000} height={680} onClose={onClose}>
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--cds-border)] pl-5 pr-3">
        <span className="text-[14px] font-medium text-[var(--cds-text-primary)]">剧集</span>
        <span className="text-[12px] text-[var(--cds-text-muted)]">{items ? `${items.length} 集` : '读取中…'}</span>
        <div className="ml-auto flex items-center gap-1.5">
          <CdsButton size="xs" variant="ghost" icon={<Plus size={13} />} onClick={() => setCreating((v) => !v)}>
            新建一集
          </CdsButton>
          <CdsButton size="xs" variant="ghost" icon={<Play size={13} />} onClick={() => playable[0] && playFrom(playable[0].id)} disabled={!playable.length}>
            从头放映
          </CdsButton>
          <DialogClose />
        </div>
      </div>

      {creating && (
        <div className="ba-fade-in flex shrink-0 items-center gap-2 border-b border-[var(--cds-border)] px-5 py-2.5 text-[12px]">
          <input
            autoFocus
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && newTitle.trim() && void create()}
            placeholder="这一集的标题"
            className="h-7 flex-1 rounded-md bg-[var(--cds-fill-secondary)] px-2 outline-none placeholder:text-[var(--cds-text-muted)]"
          />
          <CdsButton size="xs" variant="primary" onClick={() => void create()} disabled={!newTitle.trim()}>
            新建
          </CdsButton>
        </div>
      )}

      {error && (
        <div className="shrink-0 px-5 py-2 text-[12px] text-[var(--cds-fill-danger)]">
          {error}
          <button className="ml-2 underline" onClick={() => setError(null)}>
            知道了
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))' }}>
          {(items ?? []).map((it, i) => {
            const cover = it.cover ? getBackground(it.cover) : undefined
            const isCurrent = it.id === EPISODE_ID
            return (
              <div
                key={it.id}
                onClick={() => void open(it.id)}
                className={`ba-press group relative cursor-pointer overflow-hidden rounded-lg bg-[var(--cds-surface-2)] ${
                  isCurrent ? 'ring-2 ring-[var(--cds-clay)]' : 'ring-1 ring-[var(--cds-border)] hover:ring-[var(--cds-text-muted)]'
                }`}
              >
                <div className="relative aspect-video bg-[#1b1d1f]">
                  {cover && <img src={assetUrl(cover.path)} alt="" className="size-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.04]" draggable={false} />}
                  <span className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[11px] text-white">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {isCurrent && <span className="absolute right-2 top-2 rounded-md bg-[var(--cds-clay)] px-1.5 py-0.5 text-[11px] text-white">正在编辑</span>}
                  {switching === it.id && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-[12px] text-white">打开中…</span>}
                  <button
                    title="从这一集开始连续放映"
                    disabled={!!it.error || it.lines === 0}
                    onClick={(e) => {
                      e.stopPropagation()
                      playFrom(it.id)
                    }}
                    className="absolute bottom-2 right-2 flex size-9 items-center justify-center rounded-full bg-white/90 text-[#1b1d1f] opacity-0 shadow transition group-hover:opacity-100 disabled:hidden"
                  >
                    <Play size={16} className="ml-0.5" />
                  </button>
                </div>
                <div className="flex items-start gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-[var(--cds-text-primary)]">{it.title ?? it.id}</div>
                    <div className="mt-0.5 truncate text-[11px] text-[var(--cds-text-muted)]">
                      {it.error ?? [it.number && it.number < 1000 ? `第 ${it.number} 集` : null, `${it.lines} 句`].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="flex shrink-0 opacity-0 transition group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                    <CdsButton size="xs" variant="ghost" icon={<ArrowUp size={13} />} onClick={() => move(i, -1)} disabled={i === 0} title="往前排" />
                    <CdsButton size="xs" variant="ghost" icon={<ArrowDown size={13} />} onClick={() => move(i, 1)} disabled={i === (items?.length ?? 0) - 1} title="往后排" />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </AppDialog>
  )
}
