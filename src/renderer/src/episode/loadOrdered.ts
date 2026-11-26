import { parseEpisode } from './parse'
import { playOrder, type Episode, type StoryNode } from './types'

// 读另一集（不是当前打开的那集）：渲染、预览、连续放映都用
export async function loadEpisodeFile(id: string): Promise<Episode> {
  const files = await window.electronAPI!.workspace.load(id)
  if (files.episode === null) throw new Error(`${id} 还没有演出文件`)
  const { episode, error } = parseEpisode(files.episode)
  if (!episode) throw new Error(`${id}/episode.json 读不了：${error}`)
  return episode
}

export async function loadOrdered(id: string): Promise<StoryNode[]> {
  return playOrder(await loadEpisodeFile(id)).ordered
}
