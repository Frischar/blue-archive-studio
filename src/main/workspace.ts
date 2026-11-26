import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, watch, writeFileSync, type FSWatcher } from 'fs'
import { join, resolve } from 'path'
import { playOrder, type Episode } from '../shared/episode'
import type { EpisodeListItem } from '../shared/library'
import { readAppConfig, writeAppConfig } from './paths'

// 剧集工作区：<集ID>/episode.json、script.md、comments.json；根目录 library.json 记顺序和上次打开的集

export function resolveWorkspaceDir(): string {
  // 优先级：BA_WORKSPACE_DIR > 用户选择 > 开发环境的 ./workspace > 文稿/BlueArchiveStudio/workspace
  if (process.env.BA_WORKSPACE_DIR && existsSync(process.env.BA_WORKSPACE_DIR)) {
    return resolve(process.env.BA_WORKSPACE_DIR)
  }
  const cfg = readAppConfig()
  if (cfg.workspaceDir && existsSync(cfg.workspaceDir)) {
    return resolve(cfg.workspaceDir)
  }
  if (!app.isPackaged) {
    const devDir = resolve('workspace')
    mkdirSync(devDir, { recursive: true })
    return devDir
  }
  const docsDir = join(app.getPath('documents'), 'BlueArchiveStudio', 'workspace')
  mkdirSync(docsDir, { recursive: true })
  return docsDir
}

export let WORKSPACE_DIR = resolveWorkspaceDir()

export function setWorkspaceDir(newDir: string): void {
  WORKSPACE_DIR = resolve(newDir)
  mkdirSync(WORKSPACE_DIR, { recursive: true })
  writeAppConfig({ workspaceDir: WORKSPACE_DIR })
  for (const w of watchers.values()) w.close()
  watchers.clear()
  current = readLibrary().current ?? 'ep001'
}

export async function pickWorkspaceDir(): Promise<{ success: boolean; dir: string }> {
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]
  const res = await dialog.showOpenDialog(win, {
    title: '选择或新建剧本工作区目录 (保存与加载剧集)',
    defaultPath: existsSync(WORKSPACE_DIR) ? WORKSPACE_DIR : undefined,
    properties: ['openDirectory', 'createDirectory']
  })
  if (res.canceled || !res.filePaths[0]) {
    return { success: false, dir: WORKSPACE_DIR }
  }
  const chosen = res.filePaths[0]
  setWorkspaceDir(chosen)
  if (win) win.webContents.reload()
  return { success: true, dir: chosen }
}

const FILES = { episode: 'episode.json', script: 'script.md', comments: 'comments.json' } as const
type Part = keyof typeof FILES

export interface EpisodeFiles {
  episode: string | null
  script: string | null
  comments: string | null
}

const episodeDir = (id: string): string => join(WORKSPACE_DIR, id)

const lastWritten = new Map<string, string>()

function readPart(id: string, part: Part): string | null {
  const file = join(episodeDir(id), FILES[part])
  return existsSync(file) ? readFileSync(file, 'utf-8') : null
}

// 先写临时文件再改名，避免 agent 或监听读到写了一半的文件
export function writePart(id: string, part: Part, text: string): void {
  const dir = episodeDir(id)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, FILES[part])
  const tmp = `${file}.tmp`
  lastWritten.set(file, text)
  writeFileSync(tmp, text, 'utf-8')
  renameSync(tmp, file)
}

export function writeFromAgent(id: string, part: Part, text: string, quiet = false): void {
  writePart(id, part, text)
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('workspace:external', id, part, text, quiet)
}

export function readPartText(id: string, part: Part): string | null {
  return readPart(id, part)
}

export function loadEpisode(id: string): EpisodeFiles {
  return { episode: readPart(id, 'episode'), script: readPart(id, 'script'), comments: readPart(id, 'comments') }
}

const watchers = new Map<string, FSWatcher>()

function watchEpisode(id: string): void {
  if (watchers.has(id)) return
  const dir = episodeDir(id)
  mkdirSync(dir, { recursive: true })
  const timers = new Map<Part, NodeJS.Timeout>()
  const w = watch(dir, (_event, name) => {
    const part = (Object.keys(FILES) as Part[]).find((p) => FILES[p] === name)
    if (!part) return
    clearTimeout(timers.get(part))
    timers.set(
      part,
      setTimeout(() => {
        const file = join(dir, FILES[part])
        const text = readPart(id, part)
        if (text === null || text === lastWritten.get(file)) return
        lastWritten.set(file, text)
        for (const win of BrowserWindow.getAllWindows()) win.webContents.send('workspace:external', id, part, text)
      }, 80)
    )
  })
  watchers.set(id, w)
}

export function registerWorkspaceIpc(): void {
  ipcMain.handle('workspace:info', () => ({ dir: WORKSPACE_DIR }))
  ipcMain.handle('workspace:pick-dir', () => pickWorkspaceDir())
  ipcMain.handle('workspace:open-in-finder', async () => {
    mkdirSync(WORKSPACE_DIR, { recursive: true })
    await shell.openPath(WORKSPACE_DIR)
    return { success: true, dir: WORKSPACE_DIR }
  })
  ipcMain.handle('workspace:load', (_e, id: string) => {
    watchEpisode(id)
    return loadEpisode(id)
  })
  ipcMain.handle('workspace:save', (_e, id: string, part: Part, text: string) => {
    if (!(part in FILES)) throw new Error(`未知的文件类型：${part}`)
    writePart(id, part, text)
  })
}

const libraryFile = (): string => join(WORKSPACE_DIR, 'library.json')
const ID_RE = /^[A-Za-z0-9_-]+$/

interface Library {
  order: string[]
  current: string | null
}

function readLibrary(): Library {
  try {
    const file = libraryFile()
    const d = JSON.parse(readFileSync(file, 'utf-8')) as Partial<Library>
    return { order: Array.isArray(d.order) ? d.order.filter((x) => typeof x === 'string') : [], current: typeof d.current === 'string' ? d.current : null }
  } catch {
    return { order: [], current: null }
  }
}

function writeLibrary(lib: Library): void {
  mkdirSync(WORKSPACE_DIR, { recursive: true })
  const file = libraryFile()
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(lib, null, 2) + '\n', 'utf-8')
  renameSync(tmp, file)
}

let current = process.env.BA_EPISODE ?? readLibrary().current ?? 'ep001'
export const currentEpisode = (): string => current

// 接着现有最大的集号往下排；官方导入的集号是官方段号，不算
export function nextEpisodeNumber(): number {
  return Math.max(0, ...listEpisodes().map((e) => e.number ?? 0).filter((n) => n < 1000)) + 1
}

export function listEpisodes(): EpisodeListItem[] {
  const dirs = existsSync(WORKSPACE_DIR) ? readdirSync(WORKSPACE_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()) : []
  const items = dirs.flatMap((d): EpisodeListItem[] => {
    const file = join(episodeDir(d.name), FILES.episode)
    if (!existsSync(file)) return []
    const updatedAt = statSync(file).mtimeMs
    try {
      const ep = JSON.parse(readFileSync(file, 'utf-8')) as Episode
      const { ordered } = playOrder(ep)
      const view = ordered.find((n) => n.type === 'view' && n.bg && !/^BG_(Black|White)$|^SpineBG_/.test(n.bg))
      return [
        {
          id: d.name,
          number: typeof ep.episode === 'number' ? ep.episode : null,
          title: ep.title ?? null,
          lines: ordered.filter((n) => n.type === 'message').length,
          nodes: ep.nodes.length,
          cover: view && view.type === 'view' ? view.bg : null,
          updatedAt
        }
      ]
    } catch {
      return [{ id: d.name, number: null, title: null, lines: 0, nodes: 0, cover: null, updatedAt, error: 'episode.json 不是合法 JSON' }]
    }
  })
  const order = readLibrary().order
  const rank = (id: string): number => {
    const i = order.indexOf(id)
    return i < 0 ? Number.MAX_SAFE_INTEGER : i
  }
  return items.sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id))
}

export function registerLibraryIpc(): void {
  ipcMain.on('workspace:current', (e) => {
    e.returnValue = current
  })
  ipcMain.handle('workspace:list', () => listEpisodes())
  ipcMain.handle('workspace:open', (_e, id: string) => {
    if (!ID_RE.test(id) || !existsSync(join(episodeDir(id), FILES.episode))) throw new Error(`没有这一集：${id}`)
    current = id
    writeLibrary({ ...readLibrary(), current: id })
  })
  ipcMain.handle('workspace:order', (_e, ids: string[]) => {
    writeLibrary({ ...readLibrary(), order: ids.filter((x) => ID_RE.test(x)) })
  })
  ipcMain.handle('workspace:create', (_e, id: string, title: string) => {
    if (!ID_RE.test(id)) throw new Error('集 ID 只能用字母、数字、短横线和下划线')
    if (existsSync(join(episodeDir(id), FILES.episode))) throw new Error(`${id} 已经存在`)
    const number = nextEpisodeNumber()
    writePart(id, 'script', `# ${title}\n`)
    writePart(id, 'comments', '{}\n')
    writePart(id, 'episode', JSON.stringify({ episode: number, title, start: null, nodes: [] }, null, 2) + '\n')
    const lib = readLibrary()
    writeLibrary({ ...lib, order: [...lib.order.filter((x) => x !== id), id] })
  })
}
