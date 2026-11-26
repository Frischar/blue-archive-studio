import { existsSync, readFileSync } from 'fs'
import { join, resolve } from 'path'
import { importOfficial, type ImportReport, type OfficialGroup } from '../shared/official'
import type { Episode } from '../shared/episode'
import { expressionExists } from '../shared/validate'
import { ASSETS_DIR, loadMainManifest } from './paths'

// 官方剧情：读 official/index.json（段号 → 标题）和 groups/<段号>.json，按段导入成演出文件

const officialDir = (): string => process.env.BA_OFFICIAL_DIR ?? resolve(ASSETS_DIR, '..', 'official')

export interface OfficialIndexItem {
  group: number
  title: string | null
  titleZh?: string | null
  rows: number
}

let index: OfficialIndexItem[] | null = null

function loadIndex(): OfficialIndexItem[] {
  if (index) return index
  const file = join(officialDir(), 'index.json')
  if (!existsSync(file)) throw new Error(`没有找到官方剧情索引 ${file}，先运行 python3 -I scripts/build_official.py`)
  index = JSON.parse(readFileSync(file, 'utf-8')) as OfficialIndexItem[]
  return index
}

export function searchOfficial(query: string | undefined, limit: number): { total: number; items: OfficialIndexItem[] } {
  const q = query?.trim().toLowerCase()
  const hits = loadIndex().filter(
    (x) => !q || String(x.group) === q || (x.title ?? '').toLowerCase().includes(q) || (x.titleZh ?? '').toLowerCase().includes(q)
  )
  return { total: hits.length, items: hits.slice(0, limit) }
}

export function convertOfficial(group: number): { episode: Episode; report: ImportReport; script: string } {
  const file = join(officialDir(), 'groups', `${group}.json`)
  if (!existsSync(file)) throw new Error(`没有第 ${group} 段官方剧情`)
  const g = JSON.parse(readFileSync(file, 'utf-8')) as OfficialGroup
  const m = loadMainManifest()
  const { episode, report } = importOfficial(g, {
    characters: new Set(m?.characters.map((c) => c.id) ?? []),
    backgrounds: new Set(m?.backgrounds.map((b) => b.id) ?? []),
    bgm: new Set(m?.bgm.map((b) => b.id) ?? []),
    sfx: new Set(m?.sfx?.map((x) => x.id.toLowerCase()) ?? [])
  })
  // 国际服繁中是台湾译名：名字框换成素材清单里的大陆译名；台词里只换本段出场、两字以上的名字，避免误伤普通词
  const given = (full: string): string => full.split(/\s+/).pop() ?? full
  const cnName = new Map((m?.characters ?? []).map((c) => [c.id, given(c.name_cn)]))
  const swap = new Map<string, string>()
  for (const row of g.rows)
    for (const c of Object.values(row.cast)) {
      const cn = c.spine ? cnName.get(c.spine) : undefined
      if (cn && c.nameZh && c.nameZh !== cn && c.nameZh.length >= 2) swap.set(c.nameZh, cn)
    }
  const fix = (t: string): string => [...swap].reduce((acc, [tw, cn]) => acc.split(tw).join(cn), t)
  const anims = new Map((m?.characters ?? []).map((c) => [c.id, c.animations]))
  for (const n of episode.nodes) {
    if (n.type !== 'message') continue
    const dropped: string[] = []
    if (n.speaker && n.expression && anims.has(n.speaker) && !expressionExists(anims.get(n.speaker)!, n.expression)) {
      dropped.push(`表情 ${n.speaker}:${n.expression}`)
      delete n.expression
    }
    for (const [who, face] of Object.entries(n.faces ?? {}))
      if (anims.has(who) && !expressionExists(anims.get(who)!, face)) {
        dropped.push(`表情 ${who}:${face}`)
        delete n.faces![who]
      }
    if (n.faces && !Object.keys(n.faces).length) delete n.faces
    if (dropped.length) n.official = [n.official, `素材里没有：${dropped.join('、')}`].filter(Boolean).join('\n')
  }

  for (const n of episode.nodes) {
    if (n.type !== 'message') continue
    if (n.speaker && cnName.has(n.speaker) && n.name && !/[?？]/.test(n.name)) n.name = cnName.get(n.speaker)!
    else if (n.name) n.name = fix(n.name)
    n.text = fix(n.text)
  }

  const script = [
    `# ${episode.title}`,
    '',
    `官方剧情第 ${group} 段，导入的原文。`,
    '',
    ...episode.nodes.flatMap((n) => {
      if (n.type !== 'message') return []
      const who = n.name ?? (n.speaker ? n.speaker : null)
      return [who ? `**${who}**：${n.text.replace(/\n/g, ' ')}` : n.text.replace(/\n/g, ' '), '']
    })
  ].join('\n')
  return { episode, report, script }
}
