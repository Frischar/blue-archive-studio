// 剧集列表的一项，主进程、预加载脚本和界面共用
export interface EpisodeListItem {
  id: string
  number: number | null
  title: string | null
  lines: number
  nodes: number
  // 播放主线上第一个背景，列表里当封面
  cover: string | null
  updatedAt: number
  error?: string
}
