import { ColorMatrixFilter, Container, Graphics, Text, TextStyle } from 'pixi.js'
import { BLOCKING, FX_COLOR, FX_DEFAULT, effectSpan, type Effect, type ToneMode } from '../../../shared/effects'
import { FONT, FONT_BOLD } from './fonts'
import { TitleCard } from './TitleCard'

interface Running {
  fx: Effect
  t: number
  span: number
  view: Container | null
}

const easeOut = (x: number): number => 1 - Math.pow(1 - x, 3)
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x))

// 舞台特效：只靠 update(dt) 推进。震屏改 world / bg 位移，色调挂在 world 上，标题卡、地点条、闪光画在 overlay
export class StageFx {
  private running: Running[] = []
  private tone: ToneMode = 'normal'
  speed = 1

  constructor(
    private readonly world: Container,
    private readonly bg: Container,
    private readonly overlay: Container,
    private readonly w: number,
    private readonly h: number
  ) {}

  setTone(mode: ToneMode): void {
    if (mode === this.tone) return
    this.tone = mode
    if (mode === 'normal') {
      this.world.filters = []
      return
    }
    const f = new ColorMatrixFilter()
    if (mode === 'gray') f.desaturate()
    else if (mode === 'sepia') f.sepia(false)
    else {
      f.brightness(0.62, false)
      f.tint(0x9fb4ff, true)
    }
    this.world.filters = [f]
  }

  start(list: Effect[]): void {
    for (const fx of list) {
      if (fx.type === 'tone') continue
      const delay = 'delay' in fx ? (fx.delay ?? 0) : 0
      this.running.push({ fx, t: -delay, span: effectSpan(fx), view: null })
    }
    this.apply()
  }

  blocking(): boolean {
    return this.running.some((r) => BLOCKING.has(r.fx.type))
  }

  update(dt: number): void {
    for (const r of this.running) r.t += r.fx.type === 'wait' ? dt * this.speed : dt
    this.apply()
  }

  finishBlocking(): void {
    for (const r of this.running) if (BLOCKING.has(r.fx.type)) r.t = r.span
    this.apply()
  }

  clear(): void {
    for (const r of this.running) r.view?.destroy({ children: true })
    this.running = []
    this.place(this.world, 0, 0, 0)
    this.place(this.bg, 0, 0, 0)
  }

  private apply(): void {
    let worldX = 0
    let worldY = 0
    let bgX = 0
    let bgY = 0
    let worldAmp = 0
    let bgAmp = 0
    for (const r of this.running) {
      if (r.t < 0) continue
      const p = r.span > 0 ? clamp01(r.t / r.span) : 1
      switch (r.fx.type) {
        case 'shake': {
          const amp = (r.fx.strength ?? FX_DEFAULT.shake.strength) * (1 - p)
          const dx = amp * Math.sin(r.t * 2 * Math.PI * 17)
          const dy = amp * 0.6 * Math.sin(r.t * 2 * Math.PI * 23 + 1.3)
          if (r.fx.target === 'bg') {
            bgX += dx
            bgY += dy
            bgAmp += amp
          } else {
            worldX += dx
            worldY += dy
            worldAmp += amp
          }
          break
        }
        case 'flash': {
          const v = r.view ?? (r.view = this.fill(FX_COLOR[r.fx.color ?? FX_DEFAULT.flash.color]))
          const rise = 0.08
          v.alpha = r.t < rise ? r.t / rise : 1 - clamp01((r.t - rise) / Math.max(0.01, r.span - rise))
          break
        }
        case 'fade': {
          const v = r.view ?? (r.view = this.fill(FX_COLOR[r.fx.color ?? FX_DEFAULT.fade.color]))
          const out = r.fx.out ?? FX_DEFAULT.fade.out
          const hold = r.fx.hold ?? FX_DEFAULT.fade.hold
          const inn = r.fx.in ?? FX_DEFAULT.fade.in
          if (r.t < out) v.alpha = out > 0 ? r.t / out : 1
          else if (r.t < out + hold) v.alpha = 1
          else v.alpha = 1 - (inn > 0 ? clamp01((r.t - out - hold) / inn) : 1)
          break
        }
        case 'title': {
          const v = r.view ?? (r.view = this.titleCard(r.fx.text, r.fx.subtitle ?? null))
          const { fadeIn, fadeOut } = FX_DEFAULT.title
          if (v instanceof TitleCard) {
            v.seek(r.t)
            v.alpha = clamp01((r.span - r.t) / fadeOut)
          } else v.alpha = Math.min(clamp01(r.t / fadeIn), clamp01((r.span - r.t) / fadeOut))
          break
        }
        case 'place': {
          const v = r.view ?? (r.view = this.placeBar(r.fx.text))
          const { slide, fadeOut } = FX_DEFAULT.place
          v.x = -v.width * (1 - easeOut(clamp01(r.t / slide)))
          v.alpha = clamp01((r.span - r.t) / fadeOut)
          break
        }
      }
    }
    this.place(this.world, worldX, worldY, worldAmp)
    this.place(this.bg, bgX, bgY, bgAmp)

    this.running = this.running.filter((r) => {
      if (r.t < r.span) return true
      r.view?.destroy({ children: true })
      return false
    })
  }

  private place(c: Container, dx: number, dy: number, _amp: number): void {
    c.pivot.set(this.w / 2, this.h / 2)
    c.position.set(this.w / 2 + dx, this.h / 2 + dy)
    c.scale.set(1)
  }

  private fill(color: number): Graphics {
    const g = new Graphics().rect(0, 0, this.w, this.h).fill(color)
    g.alpha = 0
    this.overlay.addChild(g)
    return g
  }

  private titleCard(text: string, subtitle: string | null): Container {
    if (TitleCard.available()) {
      const card = new TitleCard(text, subtitle, this.w, this.h)
      this.overlay.addChild(card)
      return card
    }
    const c = new Container()
    c.alpha = 0
    c.addChild(new Graphics().rect(0, 0, this.w, this.h).fill(0x0b1220))
    const cy = this.h / 2
    const title = new Text({ text, style: new TextStyle({ fontFamily: FONT_BOLD, fontSize: 54, fill: 0xffffff }) })
    title.anchor.set(0.5, 0)
    title.position.set(this.w / 2, cy + 6)
    const lineW = Math.max(360, title.width + 120)
    c.addChild(new Graphics().rect((this.w - lineW) / 2, cy - 2, lineW, 2).fill({ color: 0x7fc7ff, alpha: 0.8 }), title)
    if (subtitle) {
      const sub = new Text({ text: subtitle, style: new TextStyle({ fontFamily: FONT, fontSize: 26, fill: 0x7fc7ff, letterSpacing: 4 }) })
      sub.anchor.set(0.5, 1)
      sub.position.set(this.w / 2, cy - 16)
      c.addChild(sub)
    }
    this.overlay.addChild(c)
    return c
  }

  private placeBar(text: string): Container {
    const c = new Container()
    const label = new Text({ text, style: new TextStyle({ fontFamily: FONT_BOLD, fontSize: 26, fill: 0xffffff }) })
    const h = 56
    const w = label.width + 92
    c.addChild(
      new Graphics()
        .poly([0, 0, w, 0, w - 28, h, 0, h])
        .fill({ color: 0x0b1220, alpha: 0.72 })
        .rect(0, 0, 8, h)
        .fill(0x3fa9f5),
      label
    )
    label.position.set(34, (h - label.height) / 2)
    c.y = 56
    this.overlay.addChild(c)
    return c
  }
}
