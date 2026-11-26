import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, shell } from 'electron'
import { spawn } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { ASSETS_DIR, isValidAssetsDir, readAppConfig, renderResolution, renderSpeed, writeAppConfig } from './paths'
import { WORKSPACE_DIR } from './workspace'
import { ffmpegPath } from './render'
import { mcpInfo } from './mcp'
import { isRenderResolution, isRenderSpeed, type RenderResolution, type RenderSpeed } from '../shared/render'

type Theme = 'system' | 'light' | 'dark'

const REPO = 'Frischar/blue-archive-studio'

const META_FILES = [
  'asset-labels.json',
  'expression-guide.json',
  'motion/motions.json',
  'emoticon-anim/emoticons.json',
  'scenario-title/title.json'
]

export function applySavedTheme(): void {
  nativeTheme.themeSource = readAppConfig().theme ?? 'system'
}

function ffmpegVersion(): Promise<{ path: string; version: string | null }> {
  const path = ffmpegPath()
  return new Promise((resolve) => {
    let out = ''
    let done = false
    const finish = (version: string | null): void => {
      if (done) return
      done = true
      resolve({ path, version })
    }
    try {
      const p = spawn(path, ['-version'])
      const timer = setTimeout(() => {
        p.kill()
        finish(null)
      }, 5000)
      p.stdout.on('data', (d) => (out += d))
      p.on('error', () => {
        clearTimeout(timer)
        finish(null)
      })
      p.on('close', (code) => {
        clearTimeout(timer)
        finish(code === 0 ? (out.split('\n')[0].match(/ffmpeg version (\S+)/)?.[1] ?? out.split('\n')[0]) : null)
      })
    } catch {
      finish(null)
    }
  })
}

interface AssetCheck {
  ok: boolean
  manifest: boolean
  total: number
  missingCount: number
  missing: string[]
}

function checkAssets(): AssetCheck {
  if (!isValidAssetsDir(ASSETS_DIR)) return { ok: false, manifest: false, total: 0, missingCount: 0, missing: [] }
  const paths = new Set<string>(META_FILES)
  try {
    const m = JSON.parse(readFileSync(join(ASSETS_DIR, 'manifest.json'), 'utf-8'))
    for (const c of m.characters ?? []) for (const f of Object.values(c.files ?? {})) paths.add(String(f))
    for (const b of m.backgrounds ?? []) {
      if (b.path) paths.add(b.path)
      if (b.spine) for (const k of ['skel', 'atlas'] as const) if (b.spine[k]) paths.add(b.spine[k])
    }
    for (const group of [m.emoticons, m.bgm, m.sfx, m.fonts]) for (const x of group ?? []) if (x.path) paths.add(x.path)
  } catch {
    return { ok: false, manifest: false, total: 0, missingCount: 0, missing: [] }
  }
  const missing = [...paths].filter((p) => !existsSync(join(ASSETS_DIR, p)))
  return { ok: missing.length === 0, manifest: true, total: paths.size, missingCount: missing.length, missing: missing.slice(0, 20) }
}

function newer(a: string, b: string): boolean {
  const pa = a.replace(/^v/, '').split('.').map(Number)
  const pb = b.replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d > 0
  }
  return false
}

async function checkUpdate(): Promise<{ current: string; latest?: string; url?: string; newer?: boolean; error?: string }> {
  const current = app.getVersion()
  try {
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'BA-Studio' }
    })
    if (!res.ok) return { current, error: `GitHub 返回 ${res.status}` }
    const r = (await res.json()) as { tag_name: string; html_url: string }
    return { current, latest: r.tag_name, url: r.html_url, newer: newer(r.tag_name, current) }
  } catch (e) {
    return { current, error: e instanceof Error ? e.message : String(e) }
  }
}

export function registerSettingsIpc(): void {
  ipcMain.on('settings:theme', (e) => {
    e.returnValue = readAppConfig().theme ?? 'system'
  })
  ipcMain.handle('settings:get', async () => ({
    theme: (readAppConfig().theme ?? 'system') as Theme,
    version: app.getVersion(),
    repo: `https://github.com/${REPO}`,
    assetsDir: ASSETS_DIR,
    workspaceDir: WORKSPACE_DIR,
    ffmpeg: await ffmpegVersion(),
    renderResolution: renderResolution(),
    renderSpeed: renderSpeed(),
    mcp: mcpInfo()
  }))
  ipcMain.handle('settings:set-render-resolution', (_e, value: RenderResolution) => {
    if (isRenderResolution(value)) writeAppConfig({ renderResolution: value })
  })
  ipcMain.handle('settings:set-theme', (_e, theme: Theme) => {
    writeAppConfig({ theme })
    nativeTheme.themeSource = theme
  })
  ipcMain.handle('settings:set-render-speed', (_e, value: RenderSpeed) => {
    if (isRenderSpeed(value)) writeAppConfig({ renderSpeed: value })
  })
  ipcMain.handle('settings:pick-ffmpeg', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const res = win
      ? await dialog.showOpenDialog(win, { title: '选择 ffmpeg 可执行文件', properties: ['openFile'] })
      : await dialog.showOpenDialog({ title: '选择 ffmpeg 可执行文件', properties: ['openFile'] })
    if (!res.canceled && res.filePaths[0]) writeAppConfig({ ffmpegPath: res.filePaths[0] })
    return ffmpegVersion()
  })
  ipcMain.handle('settings:check-assets', () => checkAssets())
  ipcMain.handle('settings:check-update', () => checkUpdate())
  ipcMain.handle('settings:open-external', (_e, url: string) => {
    if (url.startsWith('https://github.com/')) void shell.openExternal(url)
  })
  ipcMain.handle('assets:open-dir', () => shell.openPath(ASSETS_DIR))
}
