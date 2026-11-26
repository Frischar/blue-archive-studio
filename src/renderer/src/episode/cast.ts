import { getCharacter } from '../assets/manifest'

// 角色显示：名字和学校取自素材清单，这里只补节点列表里用的标识色
const COLORS: Record<string, string> = {
  shiroko: '#7aa6d8',
  hoshino: '#e79bb6'
}

export function castColor(id: string): string {
  if (COLORS[id]) return COLORS[id]
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `hsl(${h % 360} 55% 68%)`
}

export function castName(id: string | null | undefined): string {
  if (!id) return '旁白'
  const full = getCharacter(id)?.name_cn
  return full ? (full.split(/\s+/).pop() ?? full) : id
}

export function castSchool(id: string): string {
  return getCharacter(id)?.school ?? ''
}
