import type { ReactNode } from 'react'
import { ChevronRight, ChevronUp } from 'lucide-react'

interface PanelProps {
  title: string
  extra?: ReactNode
  className?: string
  children?: ReactNode
  collapsed?: boolean
  onToggle?: () => void
  axis?: 'vertical' | 'horizontal'
}

function ToggleButton({ collapsed, axis, onToggle }: { collapsed: boolean; axis: 'vertical' | 'horizontal'; onToggle: () => void }) {
  const Icon = axis === 'vertical' ? ChevronUp : ChevronRight
  return (
    <button
      type="button"
      onClick={onToggle}
      title={collapsed ? '展开' : '折叠'}
      className="ba-press flex size-6 shrink-0 items-center justify-center rounded-md text-[var(--cds-text-muted)] hover:bg-[var(--cds-fill-ghost-hover)] hover:text-[var(--cds-text-primary)]"
    >
      <Icon size={14} className={`transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${collapsed ? 'rotate-180' : ''}`} />
    </button>
  )
}

// 工作台的通用面板：标题条 + 可滚动内容区，可折叠
export function Panel({ title, extra, className = '', children, collapsed = false, onToggle, axis = 'vertical' }: PanelProps) {
  if (collapsed && axis === 'horizontal') {
    return (
      <section
        className={`flex h-full min-h-0 flex-col items-center gap-2 overflow-hidden rounded-panel bg-[var(--cds-surface-2)] py-1.5 shadow-panel ${className}`}
      >
        {onToggle && <ToggleButton collapsed axis={axis} onToggle={onToggle} />}
        <span className="text-xs font-medium text-[var(--cds-text-secondary)] [writing-mode:vertical-rl]">{title}</span>
        <div className="hidden">{children}</div>
      </section>
    )
  }

  return (
    <section
      className={`flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-panel bg-[var(--cds-surface-2)] shadow-panel ${className}`}
    >
      <header
        className={`flex h-9 shrink-0 items-center gap-1 px-2 ${collapsed ? '' : 'border-b border-[var(--cds-border)]'}`}
        onDoubleClick={(e) => e.target === e.currentTarget && onToggle?.()}
      >
        {onToggle && <ToggleButton collapsed={collapsed} axis={axis} onToggle={onToggle} />}
        <span className="mr-auto truncate pl-1 text-xs font-medium text-[var(--cds-text-secondary)]">{title}</span>
        {extra && !collapsed && <div className="flex shrink-0 items-center gap-1">{extra}</div>}
      </header>
      <div className={`min-h-0 flex-1 overflow-auto ${collapsed ? 'hidden' : 'ba-fade-in'}`}>{children}</div>
    </section>
  )
}

export function Placeholder({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-4 text-center text-xs text-[var(--cds-text-muted)]">
      {children}
    </div>
  )
}
