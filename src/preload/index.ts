import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { RenderJobInfo, RenderResolution, RenderSpeed } from '../shared/render'
import type { EpisodeListItem } from '../shared/library'
import type { ReviewFile } from '../shared/review'
import type { MomoChat, MomoChatItem } from '../shared/momotalk'

type Part = 'episode' | 'script' | 'comments'
interface EpisodeFiles {
  episode: string | null
  script: string | null
  comments: string | null
}

export type Theme = 'system' | 'light' | 'dark'
export interface FfmpegInfo {
  path: string
  version: string | null
}
export interface AppSettings {
  theme: Theme
  version: string
  repo: string
  assetsDir: string
  workspaceDir: string
  ffmpeg: FfmpegInfo
  renderResolution: RenderResolution
  renderSpeed: RenderSpeed
  mcp: { url: string; running: boolean }
}
export interface AssetCheck {
  ok: boolean
  manifest: boolean
  total: number
  missingCount: number
  missing: string[]
}
export interface UpdateCheck {
  current: string
  latest?: string
  url?: string
  newer?: boolean
  error?: string
}

const electronAPI = {
  platform: process.platform,
  episode: ipcRenderer.sendSync('workspace:current') as string,
  theme: ipcRenderer.sendSync('settings:theme') as Theme,
  getFullscreen: (): Promise<boolean> => ipcRenderer.invoke('window:get-fullscreen'),
  onFullscreenChanged: (cb: (value: boolean) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, value: boolean): void => cb(value)
    ipcRenderer.on('window:fullscreen', listener)
    return () => ipcRenderer.removeListener('window:fullscreen', listener)
  },
  workspace: {
    info: (): Promise<{ dir: string }> => ipcRenderer.invoke('workspace:info'),
    pickDir: (): Promise<{ success: boolean; dir: string }> => ipcRenderer.invoke('workspace:pick-dir'),
    openInFinder: (): Promise<{ success: boolean; dir: string }> => ipcRenderer.invoke('workspace:open-in-finder'),
    load: (id: string): Promise<EpisodeFiles> => ipcRenderer.invoke('workspace:load', id),
    save: (id: string, part: Part, text: string): Promise<void> => ipcRenderer.invoke('workspace:save', id, part, text),
    list: (): Promise<EpisodeListItem[]> => ipcRenderer.invoke('workspace:list'),
    open: (id: string): Promise<void> => ipcRenderer.invoke('workspace:open', id),
    order: (ids: string[]): Promise<void> => ipcRenderer.invoke('workspace:order', ids),
    create: (id: string, title: string): Promise<void> => ipcRenderer.invoke('workspace:create', id, title),
    onExternal: (cb: (id: string, part: Part, text: string, quiet?: boolean) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, id: string, part: Part, text: string, quiet?: boolean): void => cb(id, part, text, quiet)
      ipcRenderer.on('workspace:external', listener)
      return () => ipcRenderer.removeListener('workspace:external', listener)
    }
  },
  mcp: {
    pushSelection: (episode: string, nodeId: string | null): void => ipcRenderer.send('mcp:selection', episode, nodeId),
    onPreviewRequest: (cb: (reqId: string, episode: string, nodeId: string) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, reqId: string, episode: string, nodeId: string): void => cb(reqId, episode, nodeId)
      ipcRenderer.on('mcp:preview-request', listener)
      return () => ipcRenderer.removeListener('mcp:preview-request', listener)
    },
    sendPreviewResult: (reqId: string, result: { ok: boolean; dataUrl?: string; error?: string }): void =>
      ipcRenderer.send('mcp:preview-result', reqId, result)
  },
  render: {
    start: (episode: string): Promise<RenderJobInfo> => ipcRenderer.invoke('render:start', episode),
    onRun: (cb: (id: string, episode: string, fps: number, width: number, height: number, speed: RenderSpeed) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, id: string, episode: string, fps: number, width: number, height: number, speed: RenderSpeed): void =>
        cb(id, episode, fps, width, height, speed)
      ipcRenderer.on('render:run', listener)
      return () => ipcRenderer.removeListener('render:run', listener)
    },
    onStatus: (cb: (job: RenderJobInfo) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, job: RenderJobInfo): void => cb(job)
      ipcRenderer.on('render:status', listener)
      return () => ipcRenderer.removeListener('render:status', listener)
    },
    frame: (id: string, data: Uint8Array): Promise<void> => ipcRenderer.invoke('render:frame', id, data),
    chunk: (id: string, data: Uint8Array): void => ipcRenderer.send('render:chunk', id, data),
    progress: (id: string, progress: number): void => ipcRenderer.send('render:progress', id, progress),
    finish: (id: string, timeline: unknown): void => ipcRenderer.send('render:finish', id, timeline),
    fail: (id: string, message: string): void => ipcRenderer.send('render:fail', id, message),
    cancel: (id: string): Promise<void> => ipcRenderer.invoke('render:cancel', id),
    onStop: (cb: (id: string) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, id: string): void => cb(id)
      ipcRenderer.on('render:stop', listener)
      return () => ipcRenderer.removeListener('render:stop', listener)
    }
  },
  review: {
    get: (episode: string): Promise<ReviewFile> => ipcRenderer.invoke('review:get', episode),
    resolve: (episode: string, id: string, accept: boolean, excluded: string[] = []): Promise<ReviewFile> =>
      ipcRenderer.invoke('review:resolve', episode, id, accept, excluded),
    undo: (episode: string, id: string): Promise<ReviewFile> => ipcRenderer.invoke('review:undo', episode, id),
    note: (episode: string, id: string, note: string): Promise<ReviewFile> => ipcRenderer.invoke('review:note', episode, id, note),
    createTask: (episode: string, text: string, from?: string | null, to?: string | null): Promise<ReviewFile> =>
      ipcRenderer.invoke('review:task-create', episode, text, from, to),
    closeTask: (episode: string, id: string): Promise<ReviewFile> => ipcRenderer.invoke('review:task-close', episode, id),
    onChanged: (cb: (episode: string, review: ReviewFile) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, episode: string, review: ReviewFile): void => cb(episode, review)
      ipcRenderer.on('review:changed', listener)
      return () => ipcRenderer.removeListener('review:changed', listener)
    }
  },
  momotalk: {
    list: (): Promise<MomoChatItem[]> => ipcRenderer.invoke('momotalk:list'),
    load: (id: string): Promise<MomoChat | null> => ipcRenderer.invoke('momotalk:load', id),
    save: (id: string, chat: MomoChat): Promise<void> => ipcRenderer.invoke('momotalk:save', id, chat),
    create: (student: string, title: string): Promise<string> => ipcRenderer.invoke('momotalk:create', student, title),
    trash: (id: string): Promise<void> => ipcRenderer.invoke('momotalk:trash', id),
    assets: (): Promise<{ portraits: string[]; stickers: string[] }> => ipcRenderer.invoke('momotalk:assets')
  },
  settings: {
    get: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
    setTheme: (theme: Theme): Promise<void> => ipcRenderer.invoke('settings:set-theme', theme),
    setRenderResolution: (value: RenderResolution): Promise<void> => ipcRenderer.invoke('settings:set-render-resolution', value),
    setRenderSpeed: (value: RenderSpeed): Promise<void> => ipcRenderer.invoke('settings:set-render-speed', value),
    pickFfmpeg: (): Promise<FfmpegInfo> => ipcRenderer.invoke('settings:pick-ffmpeg'),
    checkAssets: (): Promise<AssetCheck> => ipcRenderer.invoke('settings:check-assets'),
    checkUpdate: (): Promise<UpdateCheck> => ipcRenderer.invoke('settings:check-update'),
    openExternal: (url: string): Promise<void> => ipcRenderer.invoke('settings:open-external', url)
  },
  assets: {
    openDir: (): Promise<string> => ipcRenderer.invoke('assets:open-dir'),
    getDir: (): Promise<string> => ipcRenderer.invoke('assets:get-dir'),
    hasValidDir: (): Promise<boolean> => ipcRenderer.invoke('assets:has-valid-dir'),
    pickDir: (): Promise<{ success: boolean; dir: string; error?: string }> => ipcRenderer.invoke('assets:pick-dir')
  }
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)

export type ElectronAPI = typeof electronAPI
