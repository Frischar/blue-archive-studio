import { useEffect, useRef, useState } from 'react'
import { ClaudeDesktopHeader } from './ui/ClaudeDesktopHeader'
import { SegmentedControl } from './ui/SegmentedControl'
import { Panel as ResizablePanel, PanelGroup } from 'react-resizable-panels'
import { DockCard, DockHandle } from './components/Dock'
import { PropsPanel } from './panels/PropsPanel'
import { StagePanel } from './panels/StagePanel'
import { usePlayOrder, useWorkbench, WorkbenchProvider } from './episode/store'
import { JsonPanel } from './panels/JsonPanel'
import { NodeList } from './panels/NodeList'
import { ScriptPanel } from './panels/ScriptPanel'
import { AssetBrowser } from './panels/AssetBrowser'
import { SyncBadge } from './components/SyncBadge'
import { EPISODE_ID, useWorkspaceSync } from './episode/useWorkspaceSync'
import { useValidation } from './episode/useValidation'
import { CheckPanel } from './panels/CheckPanel'
import { EpisodeLibrary } from './components/EpisodeLibrary'
import { NodeToolbar } from './components/NodeToolbar'
import { CdsButton } from './ui/CdsButton'
import { LayoutGrid, MessageCircleHeart, Settings } from 'lucide-react'
import { MomoTalkPage } from './momotalk/MomoTalkPage'
import { SettingsPage } from './components/SettingsPage'
import { ReviewPanel, ReviewToast, useReview } from './components/ReviewPage'
import { EMPTY_REVIEW } from '../../shared/review'

// 工作台布局（各块可拖动缩放、折叠）：
// ┌ 剧情     ┬ 节点     ┬ 属性 ┐
// ├ 剧情脚本 ┼ 预览     ┤      │
// └─────────┴──────────┴──────┘
export default function App() {
  return (
    <WorkbenchProvider>
      <Workbench />
    </WorkbenchProvider>
  )
}

function Workbench() {
  const { episode, changedNodeIds } = useWorkbench()
  const sync = useWorkspaceSync()
  const lineCount = usePlayOrder().ordered.filter((n) => n.type === 'message').length
  const [fileView, setFileView] = useState<'json' | 'check'>('json')
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [momoOpen, setMomoOpen] = useState(false)
  const [propsView, setPropsView] = useState<'props' | 'review'>('props')
  const review = useReview()
  const pending = review.proposals.filter((p) => p.status === 'open').length
  // 有新修改到达时「审批」跳一下，刚打开时读到的不算
  const [bump, setBump] = useState(false)
  const lastPending = useRef<number | null>(null)
  useEffect(() => {
    if (review === EMPTY_REVIEW) return
    const grew = lastPending.current !== null && pending > lastPending.current
    lastPending.current = pending
    if (!grew) return
    setBump(true)
    const t = setTimeout(() => setBump(false), 450)
    return () => clearTimeout(t)
  }, [review, pending])
  const [leftView, setLeftView] = useState<'script' | 'assets'>('script')
  const check = useValidation()
  const { selectedNodeId } = useWorkbench()
  useEffect(() => {
    window.electronAPI?.mcp.pushSelection(EPISODE_ID, selectedNodeId)
  }, [selectedNodeId])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault()
        setSettingsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="relative flex h-full flex-col">
      <ClaudeDesktopHeader title="Blue Archive Studio">
        <CdsButton size="xs" variant={momoOpen ? 'secondary' : 'ghost'} icon={<MessageCircleHeart size={13} />} onClick={() => setMomoOpen((v) => !v)}>
          MomoTalk
        </CdsButton>
        <CdsButton size="xs" variant="ghost" icon={<LayoutGrid size={13} />} onClick={() => setLibraryOpen(true)} title="所有剧集：切换、排序、新建、连续放映">
          剧集
        </CdsButton>
        <CdsButton size="xs" variant="ghost" icon={<Settings size={13} />} onClick={() => setSettingsOpen(true)} title="设置（⌘, / Ctrl+,）">
          设置
        </CdsButton>
        <SyncBadge status={sync.status} dir={sync.dir} changed={changedNodeIds.length} />
      </ClaudeDesktopHeader>
      {libraryOpen && <EpisodeLibrary sync={sync.status} onClose={() => setLibraryOpen(false)} />}
      {settingsOpen && <SettingsPage onClose={() => setSettingsOpen(false)} />}
      <ReviewToast />
      {/* MomoTalk 盖在工作台上面（顶栏 45px 以下），工作台不卸载，切回来时舞台和选中状态都还在 */}
      {momoOpen && (
        <div className="ba-fade-in absolute inset-x-0 bottom-0 top-[45px] z-20 bg-[var(--cds-surface-0)]">
          <MomoTalkPage />
        </div>
      )}

      <PanelGroup direction="horizontal" autoSaveId="bas-columns" className="min-h-0 flex-1 p-2">
        <ResizablePanel id="col-left" order={1} defaultSize={24} minSize={12} className="min-w-0">
          <PanelGroup direction="vertical" autoSaveId="bas-left">
            <DockCard
              id="script"
              order={1}
              axis="vertical"
              defaultSize={42}
              minSize={10}
              title={leftView === 'script' ? '剧情' : '素材库'}
              extra={
                <SegmentedControl
                  size="sm"
                  useFramerMotion={false}
                  className="w-[132px] !h-6"
                  tabs={[
                    { id: 'script', label: '剧情' },
                    { id: 'assets', label: '素材' }
                  ]}
                  value={leftView}
                  onChange={(v) => setLeftView(v as 'script' | 'assets')}
                />
              }
            >
              {leftView === 'script' ? <ScriptPanel /> : <AssetBrowser />}
            </DockCard>
            <DockHandle axis="vertical" />
            <DockCard
              id="file"
              order={2}
              axis="vertical"
              defaultSize={58}
              minSize={10}
              title="剧情脚本"
              extra={
                <SegmentedControl
                  size="sm"
                  useFramerMotion={false}
                  className="w-[176px] !h-6"
                  tabs={[
                    { id: 'json', label: 'JSON' },
                    {
                      id: 'check',
                      label: '检查',
                      badge: check.errors || check.warnings ? check.errors + check.warnings : undefined
                    }
                  ]}
                  value={fileView}
                  onChange={(v) => setFileView(v as 'json' | 'check')}
                />
              }
            >
              {fileView === 'json' ? <JsonPanel /> : <CheckPanel />}
            </DockCard>
          </PanelGroup>
        </ResizablePanel>

        <DockHandle axis="horizontal" />

        <ResizablePanel id="col-center" order={2} defaultSize={54} minSize={30} className="min-w-0">
          <PanelGroup direction="vertical" autoSaveId="bas-center">
            <DockCard
              id="nodes"
              order={1}
              axis="vertical"
              defaultSize={42}
              minSize={12}
              title="节点"
              extra={
                <>
                  <NodeToolbar />
                  <span className="mr-2 truncate text-[11px] text-[var(--cds-text-muted)]">
                    {episode.episode && episode.episode < 1000 ? `第 ${episode.episode} 集 · ` : ''}
                    {episode.title} · {lineCount} 句
                  </span>
                </>
              }
            >
              <NodeList />
            </DockCard>
            <DockHandle axis="vertical" />
            <StagePanel />
          </PanelGroup>
        </ResizablePanel>

        <DockHandle axis="horizontal" />

        <DockCard
          id="props"
          order={3}
          axis="horizontal"
          defaultSize={22}
          minSize={14}
          title={propsView === 'props' ? '节点属性' : '审批'}
          extra={
            <SegmentedControl
              size="sm"
              useFramerMotion={false}
              className="w-[132px] !h-6"
              tabs={[
                { id: 'props', label: '属性' },
                { id: 'review', label: pending ? `审批 ${pending}` : '审批', bump }
              ]}
              value={propsView}
              onChange={(v) => setPropsView(v as 'props' | 'review')}
            />
          }
        >
          <div key={propsView} className="ba-fade-in h-full">
            {propsView === 'props' ? <PropsPanel /> : <ReviewPanel review={review} />}
          </div>
        </DockCard>
      </PanelGroup>
    </div>
  )
}
