// 导出视频的尺寸：舞台按 1280×720 排版，导出时按所选分辨率整体放大
export type RenderResolution = '1080p' | '2k' | '2.5k' | '4k'
export const RENDER_RESOLUTIONS: Record<RenderResolution, { label: string; width: number; height: number }> = {
  '1080p': { label: '1080P', width: 1920, height: 1080 },
  '2k': { label: '2K', width: 2048, height: 1152 },
  '2.5k': { label: '2.5K', width: 2560, height: 1440 },
  '4k': { label: '4K', width: 3840, height: 2160 }
}
export const DEFAULT_RESOLUTION: RenderResolution = '1080p'
export const isRenderResolution = (v: unknown): v is RenderResolution => typeof v === 'string' && v in RENDER_RESOLUTIONS

export type RenderSpeed = 1 | 2
export const isRenderSpeed = (v: unknown): v is RenderSpeed => v === 1 || v === 2

export interface RenderJobInfo {
  id: string
  episode: string
  state: 'running' | 'encoding' | 'done' | 'failed' | 'canceled'
  // 0~1
  progress: number
  frames: number
  width: number
  height: number
  speed: RenderSpeed
  output?: string
  subtitles?: string
  error?: string
  startedAt: number
  finishedAt?: number
}
