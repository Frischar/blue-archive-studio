import type { Episode } from './types'

const NODE_TYPES = new Set(['view', 'message', 'video', 'music', 'choice'])

// 只做能否当作演出文件读进来的结构检查；内容是否合理交给检查器
export function parseEpisode(text: string): { episode?: Episode; error?: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { error: (e as Error).message }
  }
  const ep = data as Episode
  if (!ep || typeof ep !== 'object' || !Array.isArray(ep.nodes)) return { error: '缺少 nodes 数组' }
  const ids = new Set<string>()
  for (const [i, n] of ep.nodes.entries()) {
    if (!n || typeof n.id !== 'string') return { error: `nodes[${i}] 缺少 id` }
    if (!NODE_TYPES.has(n.type)) return { error: `${n.id} 的 type 不是 view / message / video / music / choice` }
    if (n.type === 'choice' && !Array.isArray(n.options)) return { error: `选项节点 ${n.id} 缺少 options 数组` }
    if (ids.has(n.id)) return { error: `节点 ID 重复：${n.id}` }
    ids.add(n.id)
  }
  return { episode: ep }
}

export const serializeEpisode = (ep: Episode): string => JSON.stringify(ep, null, 2) + '\n'

export function diffNodes(before: Episode, after: Episode): string[] {
  const old = new Map(before.nodes.map((n) => [n.id, JSON.stringify(n)]))
  return after.nodes.filter((n) => old.get(n.id) !== JSON.stringify(n)).map((n) => n.id)
}
