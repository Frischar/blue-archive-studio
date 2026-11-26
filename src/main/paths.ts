import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'
import type { AssetIndex } from '../shared/validate'
import { DEFAULT_RESOLUTION, isRenderResolution, isRenderSpeed, type RenderResolution, type RenderSpeed } from '../shared/render'

// 构建时注入的素材目录；运行时可用 BA_ASSETS_DIR 覆盖
declare const __BA_ASSETS_DIR__: string

interface AppConfig {
  assetsDir?: string
  workspaceDir?: string
  theme?: 'system' | 'light' | 'dark'
  ffmpegPath?: string
  renderResolution?: string
  renderSpeed?: number
}

function getConfigPath(): string {
  try {
    return join(app.getPath('userData'), 'studio-config.json')
  } catch {
    return join(process.cwd(), 'studio-config.json')
  }
}

export function readAppConfig(): AppConfig {
  try {
    const p = getConfigPath()
    if (existsSync(p)) {
      return JSON.parse(readFileSync(p, 'utf-8'))
    }
  } catch {}
  return {}
}

export function writeAppConfig(cfg: Partial<AppConfig>): void {
  try {
    const p = getConfigPath()
    mkdirSync(app.getPath('userData'), { recursive: true })
    const current = readAppConfig()
    writeFileSync(p, JSON.stringify({ ...current, ...cfg }, null, 2), 'utf-8')
  } catch (e) {
    console.error('保存配置失败', e)
  }
}

export function renderResolution(): RenderResolution {
  const v = readAppConfig().renderResolution
  return isRenderResolution(v) ? v : DEFAULT_RESOLUTION
}

export function renderSpeed(): RenderSpeed {
  const v = readAppConfig().renderSpeed
  return isRenderSpeed(v) ? v : 1
}

export function isValidAssetsDir(dir: string | null | undefined): boolean {
  if (!dir) return false
  try {
    return existsSync(join(dir, 'manifest.json'))
  } catch {
    return false
  }
}

export function resolveAssetsDir(): string {
  // 优先级：BA_ASSETS_DIR > 用户选择 > 开发环境的 assets/ba-assets；打包版首次返回空，触发选择弹窗
  if (process.env.BA_ASSETS_DIR && isValidAssetsDir(process.env.BA_ASSETS_DIR)) {
    return resolve(process.env.BA_ASSETS_DIR)
  }
  const cfg = readAppConfig()
  if (cfg.assetsDir && isValidAssetsDir(cfg.assetsDir)) {
    return cfg.assetsDir
  }
  if (!app.isPackaged) {
    if (typeof __BA_ASSETS_DIR__ !== 'undefined' && isValidAssetsDir(__BA_ASSETS_DIR__)) {
      return __BA_ASSETS_DIR__
    }
    const fallback = resolve('assets/ba-assets')
    if (isValidAssetsDir(fallback)) {
      return fallback
    }
  }
  return ''
}

export let ASSETS_DIR = resolveAssetsDir()

export function setAssetsDir(newDir: string): boolean {
  if (!isValidAssetsDir(newDir)) return false
  ASSETS_DIR = resolve(newDir)
  writeAppConfig({ assetsDir: ASSETS_DIR })
  cached = undefined
  return true
}

interface ManifestCharacter {
  id: string
  name_cn: string
  name_jp?: string
  animations: string[]
}

export interface MainManifest {
  characters: (ManifestCharacter & { school?: string })[]
  backgrounds: { id: string; description?: string; spine?: unknown }[]
  emoticons: { id: string }[]
  bgm: { id: string; title?: string; description?: string; path?: string }[]
  sfx?: { id: string; path: string }[]
}

let cached: MainManifest | null | undefined

function readSchools(): Map<string, string> {
  const out = new Map<string, string>()
  const file = join(ASSETS_DIR, 'tools/data/students_data.csv')
  if (!existsSync(file)) return out
  const lines = readFileSync(file, 'utf-8').replace(/^﻿/, '').split(/\r?\n/)
  const head = lines[0].split(',')
  const fileCol = head.indexOf('file_id')
  for (const line of lines.slice(1)) {
    const cells = line.split(',')
    const school = cells[cells.length - 1]
    if (cells[fileCol]) out.set(cells[fileCol].toLowerCase(), school)
  }
  return out
}

export function loadMainManifest(): MainManifest | null {
  if (cached !== undefined) return cached
  try {
    const m = JSON.parse(readFileSync(join(ASSETS_DIR, 'manifest.json'), 'utf-8')) as MainManifest
    const schools = readSchools()
    for (const c of m.characters) c.school = schools.get(c.id.toLowerCase())
    cached = m
  } catch {
    cached = null
  }
  return cached
}

export function assetIndex(): AssetIndex | null {
  return loadMainManifest()
}
