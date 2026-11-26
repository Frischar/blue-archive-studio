// 特效：挂在节点的 fx 数组上，节点开始播放时一起触发（各自可用 delay 错开）。
// 舞台播放、检查器、时长估算共用这里的类型和默认值。

export type FxColor = 'black' | 'white' | 'red'
export const FX_COLOR: Record<FxColor, number> = { black: 0x000000, white: 0xffffff, red: 0xc8102e }

// 画面色调：回忆、夜晚等，一直保持到下一次 tone
export type ToneMode = 'normal' | 'gray' | 'sepia' | 'night'

interface FxBase {
  delay?: number
}

// 章节标题卡：黑底居中大标题，盖住画面，播完才开始这一句
export interface TitleFx extends FxBase {
  type: 'title'
  text: string
  subtitle?: string | null
  duration?: number
}

// 地点条：左上角滑入的地点名，不挡后面的台词
export interface PlaceFx extends FxBase {
  type: 'place'
  text: string
  duration?: number
}

export interface ShakeFx extends FxBase {
  type: 'shake'
  // screen = 背景和角色一起震；bg = 只震背景
  target?: 'screen' | 'bg'
  strength?: number
  duration?: number
}

export interface FlashFx extends FxBase {
  type: 'flash'
  color?: FxColor
  duration?: number
}

// 闪黑 / 闪白：渐渐盖住、停一下、再揭开
export interface FadeFx extends FxBase {
  type: 'fade'
  color?: FxColor
  out?: number
  hold?: number
  in?: number
}

export interface ToneFx {
  type: 'tone'
  mode: ToneMode
}

// 镜头：推近、平移，一直保持到下一次 camera（官方 #zmc）。x / y 是要对准的点（官方坐标：中心为 0，y 向上），
// zoom 是放大倍数（1 = 全景），duration 是移过去的秒数，0 或不写就直接切
export interface CameraFx {
  type: 'camera'
  x?: number
  y?: number
  zoom?: number
  duration?: number
}

export interface WaitFx extends FxBase {
  type: 'wait'
  duration: number
}

export type Effect = TitleFx | PlaceFx | ShakeFx | FlashFx | FadeFx | ToneFx | WaitFx | CameraFx
export type EffectType = Effect['type']

export const EFFECT_TYPES: EffectType[] = ['title', 'place', 'shake', 'flash', 'fade', 'tone', 'wait', 'camera']
export const TONE_MODES: ToneMode[] = ['normal', 'gray', 'sepia', 'night']

export const FX_DEFAULT = {
  title: { fadeIn: 0.6, duration: 2, fadeOut: 0.6 },
  place: { duration: 3, slide: 0.35, fadeOut: 0.5 },
  shake: { strength: 14, duration: 0.5 },
  flash: { color: 'white' as FxColor, duration: 0.35 },
  fade: { color: 'black' as FxColor, out: 0.4, hold: 0.2, in: 0.4 }
}

// 会挡住台词的特效：它们放完之前这一句不开始打字
export const BLOCKING: ReadonlySet<EffectType> = new Set<EffectType>(['title', 'fade', 'wait'])

export function effectSpan(fx: Effect): number {
  switch (fx.type) {
    case 'title':
      return FX_DEFAULT.title.fadeIn + (fx.duration ?? FX_DEFAULT.title.duration) + FX_DEFAULT.title.fadeOut
    case 'place':
      return fx.duration ?? FX_DEFAULT.place.duration
    case 'shake':
      return fx.duration ?? FX_DEFAULT.shake.duration
    case 'flash':
      return fx.duration ?? FX_DEFAULT.flash.duration
    case 'fade':
      return (fx.out ?? FX_DEFAULT.fade.out) + (fx.hold ?? FX_DEFAULT.fade.hold) + (fx.in ?? FX_DEFAULT.fade.in)
    case 'wait':
      return fx.duration
    case 'tone':
    case 'camera':
      return 0
  }
}

export function blockingSeconds(list: Effect[] | undefined): number {
  let t = 0
  for (const fx of list ?? []) {
    if (BLOCKING.has(fx.type)) t = Math.max(t, ('delay' in fx ? (fx.delay ?? 0) : 0) + effectSpan(fx))
  }
  return t
}

// 背景特效：这一句期间持续的氛围效果（官方 BGEffect），节点上写 bgfx
export const BG_FX = [
  'dust',
  'bigdust',
  'ash',
  'embers',
  'flashback',
  'red',
  'gray',
  'sepia',
  'focusline',
  'rain',
  'snow',
  'snowstorm',
  'mist',
  'sandstorm',
  'fire',
  'shining',
  'sakura',
  'grain',
  'tvnoise'
] as const
export type BgFx = (typeof BG_FX)[number]

export function officialBgFx(name: string): BgFx | null {
  const n = name.toLowerCase()
  const rules: [RegExp, BgFx][] = [
    [/flashback/, 'flashback'],
    [/filter_red|_red_bg/, 'red'],
    [/shader_gray|filter_gray|_gray$/, 'gray'],
    [/sepia/, 'sepia'],
    [/focusline/, 'focusline'],
    [/snowstorm/, 'snowstorm'],
    [/snow/, 'snow'],
    [/rain/, 'rain'],
    [/sandstorm|sandblow/, 'sandstorm'],
    [/bigdust/, 'bigdust'],
    [/dust/, 'dust'],
    [/ash_red|ember|scatterfire|spark/, 'embers'],
    [/ash/, 'ash'],
    [/underfire|fire/, 'fire'],
    [/mist|fog/, 'mist'],
    [/shining|twinkle|growuplight|light/, 'shining'],
    [/cherryblossom|sakura|petal/, 'sakura'],
    [/grain/, 'grain'],
    [/tvnoise|glitch|noise/, 'tvnoise']
  ]
  return rules.find(([re]) => re.test(n))?.[1] ?? null
}
