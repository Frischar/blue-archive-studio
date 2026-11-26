import { useEffect } from 'react'
import { Copy, Image, MessageSquare, Music, Split, Trash2, Undo2 } from 'lucide-react'
import { CdsButton } from '../ui/CdsButton'
import { useWorkbench, useWorkbenchDispatch, type NewNodeKind } from '../episode/store'

const typing = (): boolean => {
  const el = document.activeElement
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable)
}

// 节点增删：新节点接在选中节点后，删除后前后自动接上。⌘Z 撤销，⌘D 复制
export function NodeToolbar() {
  const { selectedNodeId, past } = useWorkbench()
  const dispatch = useWorkbenchDispatch()
  const add = (kind: NewNodeKind): void => dispatch({ type: 'node/insert', kind, after: selectedNodeId })

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || typing()) return
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault()
        dispatch({ type: 'undo' })
      } else if (e.key === 'd' && selectedNodeId) {
        e.preventDefault()
        dispatch({ type: 'node/duplicate', nodeId: selectedNodeId })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch, selectedNodeId])

  return (
    <div className="mr-2 flex items-center gap-0.5">
      <CdsButton size="xs" variant="ghost" icon={<MessageSquare size={13} />} onClick={() => add('message')} title="新建台词，接在选中节点后面">
        台词
      </CdsButton>
      <CdsButton size="xs" variant="ghost" icon={<Image size={13} />} onClick={() => add('view')} title="新建画面（换背景）">
        画面
      </CdsButton>
      <CdsButton size="xs" variant="ghost" icon={<Music size={13} />} onClick={() => add('music')} title="新建音乐（换 BGM）">
        音乐
      </CdsButton>
      <CdsButton size="xs" variant="ghost" icon={<Split size={13} />} onClick={() => add('choice')} title="新建选项：老师选一句，分支走完回到后面的节点">
        选项
      </CdsButton>
      <span className="mx-1 h-4 w-px bg-[var(--cds-border)]" />
      <CdsButton
        size="xs"
        variant="ghost"
        icon={<Copy size={13} />}
        disabled={!selectedNodeId}
        onClick={() => selectedNodeId && dispatch({ type: 'node/duplicate', nodeId: selectedNodeId })}
        title="复制选中节点（⌘D）"
      />
      <CdsButton
        size="xs"
        variant="ghost"
        icon={<Trash2 size={13} />}
        disabled={!selectedNodeId}
        onClick={() => selectedNodeId && dispatch({ type: 'node/delete', nodeId: selectedNodeId })}
        title="删除选中节点，前后自动接上（可撤销）"
      />
      <CdsButton size="xs" variant="ghost" icon={<Undo2 size={13} />} disabled={!past.length} onClick={() => dispatch({ type: 'undo' })} title="撤销（⌘Z）" />
    </div>
  )
}
