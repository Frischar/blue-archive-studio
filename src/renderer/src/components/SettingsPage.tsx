import { useEffect, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Clapperboard, FolderOpen, Info, SlidersHorizontal, Sparkles, type LucideIcon } from 'lucide-react'
import { AppDialog, DialogClose } from './AppDialog'
import { CdsButton } from '../ui/CdsButton'
import { SegmentedControl } from '../ui/SegmentedControl'
import { setTheme as applyTheme } from '../theme'
import { clickSoundOn, setClickSoundOn } from '../ui/clickSound'
import { RENDER_RESOLUTIONS, type RenderResolution, type RenderSpeed } from '../../../shared/render'
type SettingsApi = NonNullable<Window['electronAPI']>['settings']
type AppSettings = Awaited<ReturnType<SettingsApi['get']>>
type AssetCheck = Awaited<ReturnType<SettingsApi['checkAssets']>>
type UpdateCheck = Awaited<ReturnType<SettingsApi['checkUpdate']>>
type Theme = AppSettings['theme']

type Tab = 'general' | 'export' | 'ai' | 'assets' | 'about'
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'general', label: '通用', icon: SlidersHorizontal },
  { id: 'export', label: '视频导出', icon: Clapperboard },
  { id: 'ai', label: 'AI 连接', icon: Sparkles },
  { id: 'assets', label: '资源', icon: FolderOpen },
  { id: 'about', label: '关于', icon: Info }
]

function Row({ label, hint, children }: { label: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-4 border-b border-[var(--cds-border)] py-2.5 last:border-0">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-[var(--cds-text-primary)]">{label}</div>
        {hint && (
          <div className="mt-0.5 truncate text-[11.5px] text-[var(--cds-text-muted)]" title={hint}>
            {hint}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-[12px] text-[var(--cds-text-secondary)]">{children}</div>
    </div>
  )
}

const CLAUDE_CMD = (url: string): string => `claude mcp add --transport http --scope user blue-archive-studio ${url}`

export function SettingsPage({ onClose }: { onClose: () => void }) {
  const api = window.electronAPI
  const [s, setS] = useState<AppSettings | null>(null)
  const [assets, setAssets] = useState<AssetCheck | 'checking' | null>(null)
  const [update, setUpdate] = useState<UpdateCheck | 'checking' | null>(null)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState<Tab>('general')
  const [clickSound, setClickSound] = useState(clickSoundOn)

  useEffect(() => {
    void api?.settings.get().then(setS)
  }, [api])

  const setTheme = (theme: Theme): void => {
    if (!s) return
    setS({ ...s, theme })
    applyTheme(theme)
    void api?.settings.setTheme(theme)
  }

  const setResolution = (renderResolution: RenderResolution): void => {
    if (!s) return
    setS({ ...s, renderResolution })
    void api?.settings.setRenderResolution(renderResolution)
  }

  const setSpeed = (renderSpeed: RenderSpeed): void => {
    if (!s) return
    setS({ ...s, renderSpeed })
    void api?.settings.setRenderSpeed(renderSpeed)
  }

  const copyCmd = (): void => {
    if (!s) return
    void navigator.clipboard.writeText(CLAUDE_CMD(s.mcp.url)).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  const resolution = s ? RENDER_RESOLUTIONS[s.renderResolution] : null
  const assetsText =
    assets === 'checking'
      ? '检查中…'
      : !assets
        ? '看看素材文件有没有缺'
        : !assets.manifest
          ? '没有找到 manifest.json'
          : assets.ok
            ? `${assets.total} 个文件全部存在`
            : `${assets.total} 个文件中缺少 ${assets.missingCount} 个`
  const updateText =
    update === 'checking' ? '检查中…' : update?.error ? `检查失败：${update.error}` : update?.newer ? `有新版本 ${update.latest}` : update ? '已是最新' : undefined

  return (
    <AppDialog width={820} height={560} onClose={onClose}>
      <div className="flex min-h-0 flex-1">
        <nav className="flex w-44 shrink-0 flex-col gap-0.5 border-r border-[var(--cds-border)] bg-[var(--cds-surface-0)] p-2.5">
          <div className="px-2.5 pb-2 pt-1.5 text-[14px] font-medium text-[var(--cds-text-primary)]">设置</div>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`ba-press relative flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] ${
                tab === t.id ? 'font-medium text-[var(--cds-text-primary)]' : 'text-[var(--cds-text-secondary)] hover:bg-[var(--cds-fill-ghost-hover)]'
              }`}
            >
              {tab === t.id && <motion.span layoutId="settings-tab" className="absolute inset-0 rounded-md bg-[var(--cds-fill-secondary)]" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
              <t.icon size={14} className="relative" />
              <span className="relative">{t.label}</span>
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between pl-6 pr-3">
            <span key={tab} className="ba-fade-in text-[14px] font-medium text-[var(--cds-text-primary)]">{TABS.find((t) => t.id === tab)?.label}</span>
            <DialogClose />
          </div>
          <div key={tab} className="ba-fade-in min-h-0 flex-1 overflow-y-auto px-6 pb-4">
            {!api ? (
              <p className="text-[12px] text-[var(--cds-text-muted)]">只能在桌面应用里设置</p>
            ) : !s ? (
              <p className="text-[12px] text-[var(--cds-text-muted)]">读取中…</p>
            ) : tab === 'general' ? (
              <>
                <Row label="主题">
                  <SegmentedControl
                    size="sm"
                    useFramerMotion={false}
                    className="w-[220px]"
                    tabs={[
                      { id: 'system', label: '跟随系统' },
                      { id: 'light', label: '浅色' },
                      { id: 'dark', label: '深色' }
                    ]}
                    value={s.theme}
                    onChange={(v) => setTheme(v as Theme)}
                  />
                </Row>
                <Row label="按钮音效">
                  <SegmentedControl
                    size="sm"
                    useFramerMotion={false}
                    className="w-[140px]"
                    tabs={[
                      { id: 'on', label: '开' },
                      { id: 'off', label: '关' }
                    ]}
                    value={clickSound ? 'on' : 'off'}
                    onChange={(v) => {
                      setClickSound(v === 'on')
                      setClickSoundOn(v === 'on')
                    }}
                  />
                </Row>
                <Row label="工作区" hint={s.workspaceDir}>
                  <CdsButton size="xs" onClick={() => void api.workspace.openInFinder()}>
                    打开
                  </CdsButton>
                  <CdsButton size="xs" onClick={() => void api.workspace.pickDir()}>
                    更换
                  </CdsButton>
                </Row>
              </>
            ) : tab === 'export' ? (
              <>
                <Row label="分辨率" hint={resolution ? `${resolution.width}×${resolution.height}` : undefined}>
                  <SegmentedControl
                    size="sm"
                    useFramerMotion={false}
                    className="w-[280px]"
                    tabs={Object.entries(RENDER_RESOLUTIONS).map(([id, r]) => ({ id, label: r.label }))}
                    value={s.renderResolution}
                    onChange={(v) => setResolution(v as RenderResolution)}
                  />
                </Row>
                <Row label="倍速" hint="打字和句间停顿的速度">
                  <SegmentedControl
                    size="sm"
                    useFramerMotion={false}
                    className="w-[140px]"
                    tabs={[
                      { id: '1', label: '1X' },
                      { id: '2', label: '2X' }
                    ]}
                    value={String(s.renderSpeed)}
                    onChange={(v) => setSpeed(Number(v) as RenderSpeed)}
                  />
                </Row>
                <Row label="ffmpeg" hint={s.ffmpeg.version ? `${s.ffmpeg.version} · ${s.ffmpeg.path}` : '未找到，导出视频需要安装 ffmpeg'}>
                  <CdsButton size="xs" onClick={() => void api.settings.pickFfmpeg().then((ffmpeg) => setS({ ...s, ffmpeg }))}>
                    指定位置
                  </CdsButton>
                </Row>
              </>
            ) : tab === 'ai' ? (
              <>
                <Row label="MCP 服务" hint={s.mcp.url}>
                  <span className={s.mcp.running ? 'text-[#3fae7a]' : 'text-[var(--cds-fill-danger)]'}>{s.mcp.running ? '运行中' : '未运行，端口可能被占用'}</span>
                </Row>
                <Row label="连接到 Claude Code" hint={CLAUDE_CMD(s.mcp.url)}>
                  <CdsButton size="xs" onClick={copyCmd}>
                    {copied ? '已复制' : '复制命令'}
                  </CdsButton>
                </Row>
              </>
            ) : tab === 'assets' ? (
              <>
                <Row label="资源包" hint={s.assetsDir}>
                  <CdsButton size="xs" onClick={() => void api.assets.openDir()}>
                    打开
                  </CdsButton>
                  <CdsButton size="xs" onClick={() => void api.assets.pickDir()}>
                    更换
                  </CdsButton>
                </Row>
                <Row label="资源完整性" hint={assetsText}>
                  <CdsButton
                    size="xs"
                    disabled={assets === 'checking'}
                    onClick={() => {
                      setAssets('checking')
                      void api.settings.checkAssets().then(setAssets)
                    }}
                  >
                    检查
                  </CdsButton>
                </Row>
                {assets && assets !== 'checking' && assets.missing.length > 0 && (
                  <ul className="mt-2 max-h-48 overflow-y-auto rounded-md bg-[var(--cds-fill-secondary)] p-2 font-mono text-[11px] text-[var(--cds-text-secondary)]">
                    {assets.missing.map((p) => (
                      <li key={p} className="truncate" title={p}>
                        {p}
                      </li>
                    ))}
                    {assets.missingCount > assets.missing.length && <li>…还有 {assets.missingCount - assets.missing.length} 个</li>}
                  </ul>
                )}
              </>
            ) : (
              <>
                <Row label={`BA Studio v${s.version}`} hint={updateText}>
                  {update && update !== 'checking' && update.newer && update.url ? (
                    <CdsButton size="xs" variant="primary" onClick={() => void api.settings.openExternal(update.url!)}>
                      去下载
                    </CdsButton>
                  ) : (
                    <CdsButton
                      size="xs"
                      disabled={update === 'checking'}
                      onClick={() => {
                        setUpdate('checking')
                        void api.settings.checkUpdate().then(setUpdate)
                      }}
                    >
                      检查更新
                    </CdsButton>
                  )}
                </Row>
                <Row label="GitHub">
                  <CdsButton size="xs" onClick={() => void api.settings.openExternal(s.repo)}>
                    打开
                  </CdsButton>
                </Row>
                <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--cds-text-muted)]">
                  非官方同人工具，与 NEXON Games、Yostar 无关。《蔚蓝档案》相关名称和素材版权归原权利人所有。
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </AppDialog>
  )
}
