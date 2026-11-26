import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Panel as ResizablePanel, PanelResizeHandle, type ImperativePanelHandle } from 'react-resizable-panels'
import { Panel } from './Panel'

const COLLAPSED_SIZE = { vertical: 5, horizontal: 2.6 }
const TOGGLE_MS = 300

// 只在点折叠时给面板加过渡，拖动分隔条时不受影响
function animatePanels(): void {
  document.body.classList.add('ba-panels-animating')
  window.clearTimeout(animateTimer)
  animateTimer = window.setTimeout(() => document.body.classList.remove('ba-panels-animating'), TOGGLE_MS)
}
let animateTimer = 0

interface DockCardProps {
  id: string
  order: number
  title: string
  extra?: ReactNode
  axis: 'vertical' | 'horizontal'
  defaultSize: number
  minSize: number
  children?: ReactNode
}

// 可拖动缩放、可折叠的面板，放在 PanelGroup 里使用；布局由 PanelGroup 的 autoSaveId 记住
export function DockCard({ id, order, title, extra, axis, defaultSize, minSize, children }: DockCardProps) {
  const ref = useRef<ImperativePanelHandle>(null)
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => setCollapsed(ref.current?.isCollapsed() ?? false), [])

  // 折叠时等面板收完再藏内容，否则内容先消失，面板才开始动
  const holdContent = useRef(false)
  const toggle = (): void => {
    const p = ref.current
    if (!p) return
    animatePanels()
    if (p.isCollapsed()) p.expand()
    else {
      holdContent.current = true
      p.collapse()
      window.setTimeout(() => {
        holdContent.current = false
        if (ref.current?.isCollapsed()) setCollapsed(true)
      }, TOGGLE_MS)
    }
  }

  return (
    <ResizablePanel
      ref={ref}
      id={id}
      order={order}
      defaultSize={defaultSize}
      minSize={minSize}
      collapsible
      collapsedSize={COLLAPSED_SIZE[axis]}
      onCollapse={() => !holdContent.current && setCollapsed(true)}
      onExpand={() => setCollapsed(false)}
      className="min-h-0 min-w-0"
    >
      <Panel title={title} extra={extra} collapsed={collapsed} onToggle={toggle} axis={axis}>
        {children}
      </Panel>
    </ResizablePanel>
  )
}

export function DockHandle({ axis }: { axis: 'vertical' | 'horizontal' }) {
  const vertical = axis === 'horizontal'
  return (
    <PanelResizeHandle
      className={`group relative flex shrink-0 items-center justify-center ${vertical ? 'w-2' : 'h-2'}`}
    >
      <span
        className={`rounded-full bg-transparent transition-colors group-hover:bg-[var(--cds-clay)] group-data-[resize-handle-state=drag]:bg-[var(--cds-clay)] ${
          vertical ? 'h-10 w-[3px]' : 'h-[3px] w-10'
        }`}
      />
    </PanelResizeHandle>
  )
}
