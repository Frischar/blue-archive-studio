// 素材清单：读 manifest.json，学校名补自 tools/data/students_data.csv

export interface CharacterAsset {
  id: string
  name_jp: string
  name_cn: string
  spine_version: string
  files: { skel: string; atlas: string; png: string }
  animations: string[]
  school?: string
}

export interface BackgroundAsset {
  id: string
  path: string
  description?: string
  spine?: { skel: string; atlas: string; animation: string }
}

export interface EmoticonAsset {
  id: string
  path: string
  // emoticon_anim = 官方动画气泡（emoticon-anim/emoticons.json），其余是静态图
  type?: string
  sounds?: string[]
}

export interface SfxAsset {
  id: string
  path: string
}

export interface BgmAsset {
  id: string
  title?: string
  description?: string
  path: string
}

export interface FontAsset {
  id: string
  name?: string
  path: string
  usage?: string
}

export interface Manifest {
  spine_version: string
  fonts?: FontAsset[]
  characters: CharacterAsset[]
  backgrounds: BackgroundAsset[]
  emoticons: EmoticonAsset[]
  bgm: BgmAsset[]
  sfx?: SfxAsset[]
}

// 开发模式走 Vite 中间件，正式版走主进程的 ba-asset:// 协议
const ASSET_BASE = import.meta.env.DEV ? '/ba-assets/' : 'ba-asset://local/'

export const assetUrl = (rel: string): string => ASSET_BASE + rel.split('/').map(encodeURIComponent).join('/')

let manifest: Manifest | null = null
let charById = new Map<string, CharacterAsset>()

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows
}

async function loadSchools(): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  try {
    const res = await fetch(assetUrl('tools/data/students_data.csv'))
    if (!res.ok) return out
    const [head, ...rows] = parseCsv((await res.text()).replace(/^﻿/, ''))
    const fileCol = head.indexOf('file_id')
    const schoolCol = head.indexOf('school_name')
    for (const r of rows) if (r[fileCol]) out.set(r[fileCol].toLowerCase(), r[schoolCol])
  } catch {
  }
  return out
}

// 背景、BGM 的中文名和常用度（scripts/asset_labels.py 生成），素材库排序和中文搜索用
export interface AssetLabel {
  cn?: string
  uses: number
  stories: string[]
}
let labels: { backgrounds: Record<string, AssetLabel>; bgm: Record<string, AssetLabel>; characters?: Record<string, AssetLabel> } = { backgrounds: {}, bgm: {} }
export const getBgLabel = (id: string): AssetLabel | undefined => labels.backgrounds[id]
export const getBgmLabel = (id: string): AssetLabel | undefined => labels.bgm[id]
export const getCharUses = (id: string): number => labels.characters?.[id]?.uses ?? 0

// 每个角色每个表情的情绪（scripts/expression_guide.py 从官方剧情统计）
let exprGuide: Record<string, Record<string, { mood: string | null; uses: number }>> = {}
export const getExpressionMood = (char: string, expr: string): string | null => exprGuide[char]?.[expr]?.mood ?? null
export const getExpressionUses = (char: string, expr: string): number => exprGuide[char]?.[expr]?.uses ?? 0

export async function loadManifest(): Promise<Manifest | null> {
  try {
    const res = await fetch(assetUrl('manifest.json'))
    if (!res.ok) return null
    const m = (await res.json()) as Manifest
    labels = await fetch(assetUrl('asset-labels.json'))
      .then((r) => (r.ok ? r.json() : labels))
      .catch(() => labels)
    exprGuide = await fetch(assetUrl('expression-guide.json'))
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
    const schools = await loadSchools()
    for (const c of m.characters) c.school = schools.get(c.id.toLowerCase())
    manifest = m
    charById = new Map(m.characters.map((c) => [c.id, c]))
    return m
  } catch {
    return null
  }
}

export const getManifest = (): Manifest | null => manifest

const STAGE_FONTS: Record<string, string> = {
  'BA Rounded': 'ResourceHanRoundedCN-Medium',
  'BA Rounded Bold': 'ResourceHanRoundedCN-Bold',
  'BA Body': 'U-OTF-ShinMGoUpr-Medium',
  'BA Bold': 'U-OTF-ShinMGoUpr-DeBold',
  'BA Body SC': 'SourceHanSansSC-Regular',
  'BA Bold SC': 'SourceHanSansSC-Bold',
  'BA UI': 'CCG_LINESeedKR_Bd'
}

export async function loadFonts(): Promise<string[]> {
  const fonts = manifest?.fonts ?? []
  const loaded: string[] = []
  await Promise.all(
    Object.entries(STAGE_FONTS).map(async ([family, id]) => {
      const f = fonts.find((x) => x.id === id)
      if (!f) return
      try {
        const face = new FontFace(family, `url(${assetUrl(f.path)})`)
        await face.load()
        document.fonts.add(face)
        loaded.push(family)
      } catch (e) {
        console.warn(`字体加载失败：${f.path}`, e)
      }
    })
  )
  return loaded
}
export const getCharacter = (id: string): CharacterAsset | undefined => charById.get(id)
export const getBackground = (id: string): BackgroundAsset | undefined => manifest?.backgrounds.find((b) => b.id === id)
export const getEmoticon = (id: string): EmoticonAsset | undefined => manifest?.emoticons.find((e) => e.id === id)
export const getBgm = (id: string): BgmAsset | undefined => manifest?.bgm.find((b) => b.id === id)

// 官方剧情里音效名的大小写不统一（Se_Gear_02 / SE_Gear_02），按不分大小写查
let sfxByLower: Map<string, SfxAsset> | null = null
export function getSfx(id: string): SfxAsset | undefined {
  if (!sfxByLower) sfxByLower = new Map((manifest?.sfx ?? []).map((x) => [x.id.toLowerCase(), x]))
  return sfxByLower.get(id.toLowerCase())
}
