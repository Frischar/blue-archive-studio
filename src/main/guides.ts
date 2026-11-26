import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { ASSETS_DIR } from './paths'

// MCP 用的素材说明：asset-labels.json（背景、BGM 的中文名和常用度）、expression-guide.json（每个表情的情绪和台词例句）

export interface AssetLabel {
  cn?: string
  uses: number
  stories: string[]
}
export interface ExpressionInfo {
  uses: number
  mood: string | null
  moods: Record<string, number>
  samples: string[]
}

let labels: { backgrounds: Record<string, AssetLabel>; bgm: Record<string, AssetLabel>; characters?: Record<string, AssetLabel> } | null = null
let expressions: Record<string, Record<string, ExpressionInfo>> | null = null

function read<T>(name: string, fallback: T): T {
  const file = join(ASSETS_DIR, name)
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf-8')) as T) : fallback
  } catch {
    return fallback
  }
}

export function assetLabels(): NonNullable<typeof labels> {
  return (labels ??= read('asset-labels.json', { backgrounds: {}, bgm: {} }))
}

export function expressionGuide(): NonNullable<typeof expressions> {
  return (expressions ??= read('expression-guide.json', {}))
}

const ALIASES: [RegExp, string][] = [
  [/阿拜多斯/g, '阿比多斯'],
  [/千年|千禧年/g, '千禧'],
  [/格黑娜/g, '格赫娜'],
  [/十字神名/g, '神名十文字'],
  [/高地人/g, '海兰德'],
  [/格马特里亚/g, '数秘术']
]
export const normalize = (s: string): string => ALIASES.reduce((acc, [re, to]) => acc.replace(re, to), s.toLowerCase())
