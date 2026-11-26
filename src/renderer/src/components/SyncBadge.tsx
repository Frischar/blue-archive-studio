import type { SyncStatus } from '../episode/useWorkspaceSync'

const time = (at: number): string => new Date(at).toLocaleTimeString('zh-CN', { hour12: false })

// 顶栏右侧：演出文件存到了哪里、是否已保存
export function SyncBadge({ status, dir, changed }: { status: SyncStatus; dir: string | null; changed: number }) {
  let dot = 'var(--cds-text-muted)'
  let text = ''
  switch (status.kind) {
    case 'memory':
      text = '浏览器预览，只存在内存'
      break
    case 'loading':
      text = '读取中…'
      break
    case 'saving':
      dot = 'var(--cds-clay)'
      text = '保存中…'
      break
    case 'saved':
      dot = '#3fae7a'
      text = `已保存 ${time(status.at)}`
      break
    case 'external':
      dot = '#5b8def'
      text = `外部更新 ${time(status.at)}`
      break
    case 'error':
      dot = 'var(--cds-fill-danger)'
      text = status.message
      break
  }

  return (
    <div className="flex items-center gap-3 text-[11px] text-[var(--cds-text-secondary)]">
      {changed > 0 && (
        <span className="rounded-full bg-[#5b8def26] px-2 py-0.5 text-[#5b8def]">{changed} 个节点被外部改动</span>
      )}
      <span className="flex max-w-[520px] items-center gap-1.5" title={dir ?? undefined}>
        <span className="size-1.5 shrink-0 rounded-full" style={{ background: dot }} />
        <span className="truncate">{text}</span>
        {dir && <span className="truncate font-mono text-[var(--cds-text-muted)]">{dir.replace(/^.*\/(workspace\/)/, '$1')}</span>}
      </span>
    </div>
  )
}
