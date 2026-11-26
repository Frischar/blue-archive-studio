import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

// 舞台上的右键菜单：一级项可以带子菜单，子菜单可以是一排小按钮（表情编号这类）
export interface MenuItem {
  label: string
  hint?: string
  danger?: boolean
  disabled?: boolean
  onClick?: () => void
  children?: MenuItem[]
  grid?: boolean
}

export function StageMenu({ x, y, title, items, onClose }: { x: number; y: number; title?: ReactNode; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [pos, setPos] = useState({ left: x, top: y })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({ left: Math.min(x, window.innerWidth - r.width - 8), top: Math.min(y, window.innerHeight - r.height - 8) })
  }, [x, y])

  useEffect(() => {
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', esc)
    }
  }, [onClose])

  const run = (it: MenuItem): void => {
    if (it.disabled || !it.onClick) return
    it.onClick()
    onClose()
  }

  return (
    <div
      ref={ref}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 min-w-[180px] rounded-xl bg-[var(--cds-surface-popover)] p-1 text-[12.5px] text-[var(--cds-text-primary)] shadow-[var(--cds-shadow-popover)] ring-1 ring-[var(--cds-border)]"
      style={pos}
    >
      {title && <div className="px-2.5 pb-1 pt-1.5 text-[11px] text-[var(--cds-text-muted)]">{title}</div>}
      {items.map((it, i) => (
        <div key={it.label} className="relative" onMouseEnter={() => setOpen(it.children ? i : null)}>
          <button
            disabled={it.disabled}
            onClick={() => (it.children ? setOpen(i) : run(it))}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition disabled:opacity-40 ${
              open === i ? 'bg-[var(--cds-fill-ghost-hover)]' : 'hover:bg-[var(--cds-fill-ghost-hover)]'
            } ${it.danger ? 'text-[var(--cds-fill-danger)]' : ''}`}
          >
            <span className="flex-1">{it.label}</span>
            {it.hint && <span className="text-[11px] text-[var(--cds-text-muted)]">{it.hint}</span>}
            {it.children && <ChevronRight size={13} className="text-[var(--cds-text-muted)]" />}
          </button>
          {it.children && open === i && (
            <div
              className={`absolute left-full top-0 ml-1 max-h-[60vh] overflow-y-auto rounded-xl bg-[var(--cds-surface-popover)] p-1 shadow-[var(--cds-shadow-popover)] ring-1 ring-[var(--cds-border)] ${
                it.grid ? 'grid w-[300px] grid-cols-6 gap-0.5' : 'min-w-[160px]'
              }`}
            >
              {it.children.map((c) => (
                <button
                  key={c.label}
                  disabled={c.disabled}
                  onClick={() => run(c)}
                  title={c.hint}
                  className={`rounded-lg px-2.5 py-1.5 text-left transition hover:bg-[var(--cds-fill-ghost-hover)] disabled:opacity-40 ${
                    it.grid ? `whitespace-nowrap px-1 text-center font-mono text-[11.5px] ${c.label.length > 2 ? 'col-span-2' : ''}` : ''
                  }`}
                >
                  {c.label}
                  {!it.grid && c.hint && <span className="ml-2 text-[11px] text-[var(--cds-text-muted)]">{c.hint}</span>}
                  {it.grid && c.hint && <span className="block truncate font-sans text-[10px] text-[var(--cds-text-muted)]">{c.hint}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
