import { Assets, Container, Sprite, Texture } from 'pixi.js'
import { assetUrl } from '../assets/manifest'

// 官方动画数据，只靠 update(dt) 推进：
//   emoticon-anim/emoticons.json  剧情气泡（scripts/extract_emoticons.py）
//   motion/motions.json           角色动作（scripts/extract_motions.py）
//   scenario-title/title.json     标题卡（scripts/import_grok.py）

// [时间, 值, 入切线, 出切线]；切线为 null 表示阶跃
type Key = [number, number, number | null, number | null]

interface EmoNode {
  path: string
  x: number
  y: number
  sx: number
  sy: number
  rz: number
  rw: number
  sprite?: string
  w?: number
  h?: number
  pivot?: number
  alpha?: number
  tint?: [number, number, number]
  flip?: number
}

interface EmoCurve {
  path: string
  prop: string
  x?: Key[]
  y?: Key[]
  z?: Key[]
  k?: Key[]
  sprites?: [number, string | null][]
}

interface EmoData {
  nodes: EmoNode[]
  clip: { name: string; length: number; curves: EmoCurve[] } | null
  sounds: string[]
}

interface MotionData {
  length: number
  fps: number
  curves: Record<string, number[]>
}

let emoticons: Record<string, EmoData> = {}
let motions: Record<string, MotionData> = {}

export interface TitleClip {
  length: number
  curves: EmoCurve[]
}
export let titleClip: TitleClip | null = null
export const titleTextures: { deco: Texture | null; frame: Texture | null } = { deco: null, frame: null }

export async function loadOfficialAnim(): Promise<void> {
  const get = async <T,>(path: string): Promise<T | null> => {
    try {
      const r = await fetch(assetUrl(path))
      return r.ok ? ((await r.json()) as T) : null
    } catch {
      return null
    }
  }
  const tex = (path: string): Promise<Texture | null> => Assets.load<Texture>(assetUrl(path)).catch(() => null)
  const [e, m, t, deco, frame] = await Promise.all([
    get<{ emoticons: Record<string, EmoData> }>('emoticon-anim/emoticons.json'),
    get<Record<string, MotionData>>('motion/motions.json'),
    get<TitleClip>('scenario-title/title.json'),
    tex('scenario-title/Scenario_Title_Deco.png'),
    tex('scenario-title/Scenario_Title_Frame.png')
  ])
  emoticons = e?.emoticons ?? {}
  motions = m ?? {}
  titleClip = t && deco && frame ? t : null
  titleTextures.deco = deco
  titleTextures.frame = frame
}

export const hasAnimatedEmoticon = (id: string): boolean => id in emoticons
export const emoticonSounds = (id: string): string[] => emoticons[id]?.sounds ?? []

// Unity 的 Hermite 插值；时间落在首尾之外时取首尾值
export function evalKeys(keys: Key[], t: number): number {
  if (!keys.length) return 0
  if (t <= keys[0][0]) return keys[0][1]
  const last = keys[keys.length - 1]
  if (t >= last[0]) return last[1]
  let i = 0
  while (keys[i + 1][0] < t) i++
  const [t0, v0, , o0] = keys[i]
  const [t1, v1, i1] = keys[i + 1]
  if (o0 === null || i1 === null) return v0
  const dt = t1 - t0
  const s = (t - t0) / dt
  const s2 = s * s
  const s3 = s2 * s
  return (2 * s3 - 3 * s2 + 1) * v0 + (s3 - 2 * s2 + s) * o0 * dt + (-2 * s3 + 3 * s2) * v1 + (s3 - s2) * i1 * dt
}

const PIVOT: Record<number, [number, number]> = {
  0: [0, 0],
  1: [0.5, 0],
  2: [1, 0],
  3: [0, 0.5],
  4: [0.5, 0.5],
  5: [1, 0.5],
  6: [0, 1],
  7: [0.5, 1],
  8: [1, 1]
}

const textures = new Map<string, Texture>()

export async function preloadEmoticon(id: string): Promise<void> {
  const e = emoticons[id]
  if (!e) return
  const names = new Set<string>()
  for (const n of e.nodes) if (n.sprite) names.add(n.sprite)
  for (const c of e.clip?.curves ?? []) for (const [, s] of c.sprites ?? []) if (s) names.add(s)
  await Promise.all(
    [...names].map(async (n) => {
      if (textures.has(n)) return
      try {
        textures.set(n, await Assets.load<Texture>(assetUrl(`emoticon-anim/${n}.png`)))
      } catch {
      }
    })
  )
}

export class EmoticonView extends Container {
  private t = 0
  private parts = new Map<string, Container>()
  private sprites = new Map<string, Sprite>()
  private readonly data: EmoData

  constructor(id: string) {
    super()
    this.data = emoticons[id]
    for (const n of this.data.nodes) {
      const c = new Container()
      c.position.set(n.x, -n.y)
      c.scale.set(n.sx, n.sy)
      c.rotation = -2 * Math.atan2(n.rz, n.rw)
      c.alpha = n.alpha ?? 1
      if (n.sprite) {
        const s = new Sprite(textures.get(n.sprite) ?? Texture.EMPTY)
        const [ax, ay] = PIVOT[n.pivot ?? 4]
        s.anchor.set(ax, ay)
        s.width = n.w ?? s.width
        s.height = n.h ?? s.height
        if (n.tint) s.tint = (Math.round(n.tint[0] * 255) << 16) | (Math.round(n.tint[1] * 255) << 8) | Math.round(n.tint[2] * 255)
        if (n.flip === 1) s.scale.x *= -1
        if (n.flip === 2) s.scale.y *= -1
        c.addChild(s)
        this.sprites.set(n.path, s)
      }
      this.parts.set(n.path, c)
      const parent = n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : n.path === '' ? null : ''
      ;(parent === null ? this : (this.parts.get(parent) ?? this)).addChild(c)
    }
    this.apply()
  }

  get done(): boolean {
    return !this.data.clip || this.t >= this.data.clip.length
  }

  update(dt: number): void {
    this.t += dt
    this.apply()
  }

  private apply(): void {
    const clip = this.data.clip
    if (!clip) return
    const t = Math.min(this.t, clip.length)
    const colors = new Map<string, [number, number, number]>()
    for (const cv of clip.curves) {
      const c = this.parts.get(cv.path)
      if (!c) continue
      switch (cv.prop) {
        case 'pos':
          c.position.set(evalKeys(cv.x!, t), -evalKeys(cv.y!, t))
          break
        case 'scale':
          c.scale.set(evalKeys(cv.x!, t), evalKeys(cv.y!, t))
          break
        case 'mColor.a':
          c.alpha = evalKeys(cv.k!, t)
          break
        case 'm_IsActive':
          c.visible = evalKeys(cv.k!, t) > 0.5
          break
        case 'mColor.r':
        case 'mColor.g':
        case 'mColor.b': {
          const rgb = colors.get(cv.path) ?? [1, 1, 1]
          rgb['rgb'.indexOf(cv.prop.slice(-1))] = evalKeys(cv.k!, t)
          colors.set(cv.path, rgb)
          break
        }
        default:
          if (cv.sprites) {
            const s = this.sprites.get(cv.path)
            const cur = [...cv.sprites].reverse().find(([kt]) => kt <= t)
            if (s && cur?.[1]) s.texture = textures.get(cur[1]) ?? s.texture
          }
      }
    }
    for (const [path, [r, g, b]] of colors) {
      const s = this.sprites.get(path)
      if (s) s.tint = (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255)
    }
  }
}

export interface MotionPose {
  x: number
  y: number
  scaleY: number
  rotation: number
}

export const OFFICIAL_MOTION: Record<string, string> = {
  greeting: 'UIAni_SC_Char_Greeting',
  jump: 'UIAni_SC_Char_Jump',
  shake: 'UIAni_SC_Char_Shake_1',
  shake2: 'UIAni_SC_Char_Shake_2',
  falldownL: 'UIAni_SC_Char_FallDownL',
  falldownR: 'UIAni_SC_Char_FallDownR',
  flip: 'UIAni_SC_Char_Flipping'
}

export const motionLength = (clip: string): number => motions[clip]?.length ?? 0

export function samplePose(clip: string, t: number): MotionPose {
  const m = motions[clip]
  const pose = { x: 0, y: 0, scaleY: 1, rotation: 0 }
  if (!m) return pose
  const f = Math.max(0, Math.min(Math.round(t * m.fps), Math.round(m.length * m.fps)))
  const at = (k: string, def: number): number => {
    const v = m.curves[k]
    return v ? v[Math.min(f, v.length - 1)] : def
  }
  pose.x = at('0:pos.x', 0)
  pose.y = at('0:pos.y', 0)
  pose.scaleY = at('0:scale.y', 1)
  const qz = at('0:quat.z', 0)
  const qw = at('0:quat.w', 1)
  pose.rotation = 2 * Math.atan2(qz, qw)
  return pose
}
