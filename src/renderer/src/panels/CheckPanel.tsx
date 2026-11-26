import { useWorkbench, useWorkbenchDispatch } from '../episode/store'
import { SEVERITY_COLOR, useValidation } from '../episode/useValidation'

const fmtTime = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

// 左下「检查」：程序硬检查的结果，点一条跳到对应节点
export function CheckPanel() {
  const { issues, errors, warnings, estimatedSeconds } = useValidation()
  const { selectedNodeId } = useWorkbench()
  const dispatch = useWorkbenchDispatch()

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-3 border-b border-[var(--cds-border)] px-3 py-2 text-[12px]">
        <span style={{ color: errors ? SEVERITY_COLOR.error : '#3fae7a' }}>
          {errors ? `${errors} 个错误` : '没有错误'}
        </span>
        <span style={{ color: warnings ? SEVERITY_COLOR.warning : 'var(--cds-text-muted)' }}>{warnings} 个提醒</span>
        <span className="ml-auto text-[var(--cds-text-muted)]">预计时长 {fmtTime(estimatedSeconds)}</span>
      </div>
      {issues.length === 0 && <div className="p-4 text-center text-xs text-[var(--cds-text-muted)]">都检查过了，可以播放</div>}
      {issues.map((i, k) => (
        <button
          key={k}
          type="button"
          disabled={!i.nodeId}
          onClick={() => i.nodeId && dispatch({ type: 'select', nodeId: i.nodeId })}
          className={`flex gap-2 border-b border-[var(--cds-border)] px-3 py-2 text-left transition-colors enabled:hover:bg-[var(--cds-fill-ghost-hover)] ${
            i.nodeId && i.nodeId === selectedNodeId ? 'bg-[var(--cds-fill-brand-subtle)]' : ''
          }`}
        >
          <span className="mt-[5px] size-2 shrink-0 rounded-full" style={{ background: SEVERITY_COLOR[i.severity] }} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-1.5">
              <span className="font-mono text-[10.5px] text-[var(--cds-text-muted)]">
                {i.nodeId ?? '整集'}
                {i.field ? ` · ${i.field}` : ''}
              </span>
            </span>
            <span className="block text-[12.5px] leading-relaxed">{i.message}</span>
            {i.fix && <span className="block text-[11.5px] leading-relaxed text-[var(--cds-text-secondary)]">→ {i.fix}</span>}
          </span>
        </button>
      ))}
    </div>
  )
}
