import { assetUrl, getBgm, getCharacter, getSfx, parseCsv } from '../assets/manifest'

// MomoTalk 用到的素材：UI 切片（momotalk/ui）、圆头像（momotalk/portraits）、贴纸（emoticons）、音效（sfx）

export const uiUrl = (name: string): string => assetUrl(`momotalk/ui/${name}`)
export const stickerUrl = (file: string): string => assetUrl(`emoticons/${file}`)

let portraitByKey = new Map<string, string>()
let studentRows = new Map<string, { student: string; page: string }>()
let filesByStudent = new Map<string, { file: string; page: string }[]>()
let stickers: string[] = []
let loaded: Promise<void> | null = null

const keyOf = (file: string): string =>
  file
    .replace(/^(Student|NPC)_Portrait_/, '')
    .replace(/\.png$/i, '')
    .replace(/_Small$/i, '')
    .toLowerCase()

export function loadMomoAssets(): Promise<void> {
  loaded ??= (async () => {
    const api = window.electronAPI
    const list = (await api?.momotalk.assets()) ?? {
      portraits: [],
      stickers: []
    }
    stickers = list.stickers
    // 同一个人有大图和 _Small 时用大图
    const map = new Map<string, string>()
    for (const f of list.portraits) {
      const k = keyOf(f)
      if (!map.has(k) || /_Small\.png$/i.test(map.get(k)!)) map.set(k, f)
    }
    portraitByKey = map
    try {
      const res = await fetch(assetUrl('tools/data/students_data.csv'))
      if (res.ok) {
        const [head, ...rows] = parseCsv((await res.text()).replace(/^﻿/, ''))
        const [fc, sc, pc] = ['file_id', 'student_id', 'page_id'].map((c) => head.indexOf(c))
        for (const r of rows) {
          if (!r[fc]) continue
          const file = r[fc].toLowerCase()
          studentRows.set(file, { student: r[sc], page: r[pc] })
          const arr = filesByStudent.get(r[sc]) ?? []
          arr.push({ file, page: r[pc] })
          filesByStudent.set(r[sc], arr)
        }
      }
    } catch {
      studentRows = new Map()
      filesByStudent = new Map()
    }
  })()
  return loaded
}

export const getStickers = (): string[] => stickers

// 角色 ID → 圆头像：先按 ID 直接找（hoshino → Hoshino、ch0160 → CH0160），
// 找不到就找同一个学生的其他服装，同一套立绘页（page_id）优先；去掉 _mask 之类的后缀再试一次
export function portraitUrl(id: string | null | undefined): string | null {
  if (!id) return null
  const tryKey = (k: string): string | null => {
    const hit = portraitByKey.get(k)
    if (hit) return hit
    const row = studentRows.get(k)
    if (!row) return null
    const same = filesByStudent.get(row.student) ?? []
    const pick = [...same.filter((f) => f.page === row.page), ...same].find((f) => portraitByKey.has(f.file))
    return pick ? portraitByKey.get(pick.file)! : null
  }
  const lower = id.toLowerCase()
  const file = tryKey(lower) ?? tryKey(lower.replace(/_[a-z]+$/, ''))
  return file ? assetUrl(`momotalk/portraits/${file}`) : null
}

// MomoTalk 里只显示名（星野），不带姓
export function shortName(id: string | null | undefined): string {
  if (!id) return '？？？'
  const c = getCharacter(id)
  const full = c?.name_cn ?? id
  const base = full.replace(/（.*?）|\(.*?\)/g, '').trim()
  const parts = base.split(/\s+/)
  return parts[parts.length - 1] || base
}

export function fullName(id: string | null | undefined): string {
  if (!id) return '？？？'
  return getCharacter(id)?.name_cn ?? id
}

// 音效：按事件播放，素材清单里有才播
const SFX = {
  open: 'SE_MomoTalk_01',
  bubble: 'UI_Dialog_Bubble',
  select: 'UI_Bit_Select',
  notice: 'UI_Notice',
  favor: 'UI_SNS_Open'
} as const
export type MomoSfx = keyof typeof SFX

// 预览出声开关，和工作台的预览一样默认不出声
let muted = true
export const isMomoMuted = (): boolean => muted
export function setMomoMuted(v: boolean): void {
  muted = v
  if (v) stopMomoBgm()
}

export function playMomoSfx(key: MomoSfx): void {
  if (muted) return
  const s = getSfx(SFX[key])
  if (!s) return
  const a = new Audio(assetUrl(s.path))
  a.volume = 0.8
  void a.play().catch(() => {})
}

// 播放时的 BGM：换曲时淡出旧的，循环播新的；null 停止
let bgmAudio: HTMLAudioElement | null = null
function fadeOut(a: HTMLAudioElement): void {
  const step = (): void => {
    a.volume = Math.max(0, a.volume - 0.05)
    if (a.volume > 0) setTimeout(step, 40)
    else a.pause()
  }
  step()
}
export function playMomoBgm(id: string | null): void {
  if (bgmAudio) fadeOut(bgmAudio)
  bgmAudio = null
  const b = id && !muted ? getBgm(id) : undefined
  if (!b) return
  const a = new Audio(assetUrl(b.path))
  a.loop = true
  a.volume = 0.5
  void a.play().catch(() => {})
  bgmAudio = a
}
export const stopMomoBgm = (): void => playMomoBgm(null)
