import { ColorMatrixFilter, Container, FillGradient, Graphics, Sprite, Texture } from 'pixi.js'
import type { BgFx as BgFxKind } from '../../../shared/effects'

// 背景特效（官方 BGEffect）：滤镜作用在背景层，粒子等画在角色前、对话框后；固定种子随机数，只靠 update(dt) 推进，预览和渲染一致

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Particle {
  g: Graphics
  x: number
  y: number
  vx: number
  vy: number
  phase: number
  size: number
}

interface ParticleSpec {
  count: number
  draw: (g: Graphics, size: number, r: () => number) => void
  size: [number, number]
  vx: [number, number]
  vy: [number, number]
  twinkle: number
  sway: number
  spin?: number
}

const PARTICLES: Partial<Record<BgFxKind, ParticleSpec>> = {
  dust: {
    count: 46,
    size: [2, 5],
    vx: [-6, 6],
    vy: [-14, -4],
    twinkle: 0.6,
    sway: 8,
    draw: (g, s) => g.circle(0, 0, s).fill({ color: 0xfff6dc, alpha: 0.9 }).circle(0, 0, s * 2.6).fill({ color: 0xfff6dc, alpha: 0.2 })
  },
  bigdust: {
    count: 14,
    size: [40, 110],
    vx: [20, 60],
    vy: [-8, 2],
    twinkle: 0.2,
    sway: 0,
    draw: (g, s) => g.circle(0, 0, s).fill({ color: 0xc9b89a, alpha: 0.13 })
  },
  ash: {
    count: 40,
    size: [1.5, 3.5],
    vx: [-14, 8],
    vy: [16, 40],
    twinkle: 0.3,
    sway: 14,
    draw: (g, s) => g.rect(-s, -s * 0.6, s * 2, s * 1.2).fill({ color: 0x9a9a9a, alpha: 0.8 })
  },
  embers: {
    count: 44,
    size: [1.5, 3.5],
    vx: [-12, 12],
    vy: [-60, -24],
    twinkle: 0.7,
    sway: 12,
    draw: (g, s) => g.circle(0, 0, s).fill({ color: 0xff7a2a, alpha: 0.95 }).circle(0, 0, s * 2.6).fill({ color: 0xff4a1a, alpha: 0.18 })
  },
  rain: {
    count: 130,
    size: [16, 30],
    vx: [-120, -90],
    vy: [900, 1200],
    twinkle: 0,
    sway: 0,
    draw: (g, s) => g.moveTo(0, 0).lineTo(-s * 0.12, s).stroke({ width: 1.6, color: 0xe8eef8, alpha: 0.6 })
  },
  snow: {
    count: 80,
    size: [1.8, 4.5],
    vx: [-14, 10],
    vy: [30, 70],
    twinkle: 0.15,
    sway: 18,
    draw: (g, s) => g.circle(0, 0, s).fill({ color: 0xffffff, alpha: 0.9 })
  },
  snowstorm: {
    count: 200,
    size: [1.5, 4],
    vx: [-420, -260],
    vy: [120, 260],
    twinkle: 0.1,
    sway: 6,
    draw: (g, s) => g.circle(0, 0, s).fill({ color: 0xffffff, alpha: 0.85 })
  },
  sandstorm: {
    count: 120,
    size: [10, 40],
    vx: [500, 800],
    vy: [-20, 30],
    twinkle: 0.2,
    sway: 0,
    draw: (g, s) => g.moveTo(0, 0).lineTo(s, 0).stroke({ width: 1.5, color: 0xd8b98a, alpha: 0.4 })
  },
  shining: {
    count: 22,
    size: [6, 14],
    vx: [-4, 4],
    vy: [-6, 6],
    twinkle: 1,
    sway: 0,
    draw: (g, s) =>
      g
        .poly([0, -s, s * 0.22, -s * 0.22, s, 0, s * 0.22, s * 0.22, 0, s, -s * 0.22, s * 0.22, -s, 0, -s * 0.22, -s * 0.22])
        .fill({ color: 0xfffbe8, alpha: 0.95 })
  },
  sakura: {
    count: 34,
    size: [5, 9],
    vx: [30, 70],
    vy: [40, 80],
    twinkle: 0,
    sway: 26,
    spin: 2,
    draw: (g, s) => g.ellipse(0, 0, s, s * 0.6).fill({ color: 0xffc4d6, alpha: 0.95 })
  }
}

function colorFilter(kind: BgFxKind): ColorMatrixFilter | null {
  const f = new ColorMatrixFilter()
  switch (kind) {
    case 'flashback':
      f.sepia(false)
      f.saturate(-0.35, true)
      f.brightness(1.08, true)
      return f
    case 'red':
      f.desaturate()
      f.tint(0xff5a5a, true)
      return f
    case 'gray':
      f.desaturate()
      return f
    case 'sepia':
      f.sepia(false)
      return f
    default:
      return null
  }
}

export class BgFx {
  private kind: BgFxKind | null = null
  private t = 0
  private overlay = new Container()
  private particles: Particle[] = []
  private lines: Graphics | null = null
  private noise: Sprite | null = null
  private glow: Graphics | null = null
  private r = rng(1)
  private static noiseTex: Texture | null = null

  constructor(
    private readonly bg: Container,
    parent: Container,
    private readonly w: number,
    private readonly h: number
  ) {
    parent.addChild(this.overlay)
  }

  set(kind: BgFxKind | null): void {
    if (kind === this.kind) return
    this.clear()
    this.kind = kind
    if (!kind) return
    this.r = rng(kind.length * 7919 + kind.charCodeAt(0))
    const f = colorFilter(kind)
    if (f) this.bg.filters = [f]
    if (kind === 'flashback') this.overlay.addChild(this.vignette(0xffffff, 0.55))
    if (kind === 'red') this.overlay.addChild(this.vignette(0x8a0000, 0.45))
    if (kind === 'mist') {
      this.glow = new Graphics()
      this.overlay.addChild(this.glow)
    }
    if (kind === 'fire') {
      const grad = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
        colorStops: [
          { offset: 0, color: 'rgba(255,120,30,0)' },
          { offset: 1, color: 'rgba(255,90,20,0.42)' }
        ]
      })
      this.glow = new Graphics().rect(0, this.h * 0.35, this.w, this.h * 0.65).fill(grad)
      this.overlay.addChild(this.glow)
      this.spawn(PARTICLES.embers!)
    }
    if (kind === 'rain') this.overlay.addChild(new Graphics().rect(0, 0, this.w, this.h).fill({ color: 0x2a3a55, alpha: 0.22 }))
    if (kind === 'sandstorm') this.overlay.addChild(new Graphics().rect(0, 0, this.w, this.h).fill({ color: 0xc8a36a, alpha: 0.18 }))
    if (kind === 'focusline') {
      this.lines = new Graphics()
      this.overlay.addChild(this.lines)
    }
    if (kind === 'grain' || kind === 'tvnoise') {
      this.noise = new Sprite(this.noiseTexture())
      this.noise.alpha = kind === 'grain' ? 0.05 : 0.28
      this.noise.blendMode = 'add'
      this.overlay.addChild(this.noise)
      if (kind === 'tvnoise') {
        this.lines = new Graphics()
        this.overlay.addChild(this.lines)
      }
    }
    const spec = PARTICLES[kind]
    if (spec) this.spawn(spec)
    this.update(0)
  }

  clear(): void {
    this.kind = null
    this.t = 0
    this.bg.filters = []
    this.overlay.removeChildren().forEach((c) => c.destroy())
    this.particles = []
    this.lines = null
    this.noise = null
    this.glow = null
  }

  private spawn(spec: ParticleSpec): void {
    const r = this.r
    const between = ([a, b]: [number, number]): number => a + (b - a) * r()
    for (let i = 0; i < spec.count; i++) {
      const g = new Graphics()
      const size = between(spec.size)
      spec.draw(g, size, r)
      const p: Particle = { g, x: r() * this.w, y: r() * this.h, vx: between(spec.vx), vy: between(spec.vy), phase: r() * Math.PI * 2, size }
      ;(g as Graphics & { spec?: ParticleSpec }).spec = spec
      this.overlay.addChild(g)
      this.particles.push(p)
    }
  }

  private vignette(color: number, alpha: number): Graphics {
    const g = new Graphics()
    const edge = 180
    const mk = (x0: number, y0: number, x1: number, y1: number): FillGradient =>
      new FillGradient({
        type: 'linear',
        start: { x: x0, y: y0 },
        end: { x: x1, y: y1 },
        colorStops: [
          { offset: 0, color: `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})` },
          { offset: 1, color: `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},0)` }
        ]
      })
    g.rect(0, 0, this.w, edge).fill(mk(0, 0, 0, 1))
    g.rect(0, this.h - edge, this.w, edge).fill(mk(0, 1, 0, 0))
    g.rect(0, 0, edge, this.h).fill(mk(0, 0, 1, 0))
    g.rect(this.w - edge, 0, edge, this.h).fill(mk(1, 0, 0, 0))
    return g
  }

  private noiseTexture(): Texture {
    if (BgFx.noiseTex) return BgFx.noiseTex
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const ctx = c.getContext('2d')!
    const img = ctx.createImageData(c.width, c.height)
    const r = rng(42)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(r() * 255)
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    BgFx.noiseTex = Texture.from(c)
    return BgFx.noiseTex
  }

  update(dt: number): void {
    if (!this.kind) return
    this.t += dt
    const t = this.t
    for (const p of this.particles) {
      const spec = (p.g as Graphics & { spec?: ParticleSpec }).spec!
      p.x += p.vx * dt
      p.y += p.vy * dt
      const m = 60
      if (p.x < -m) p.x += this.w + 2 * m
      if (p.x > this.w + m) p.x -= this.w + 2 * m
      if (p.y < -m) p.y += this.h + 2 * m
      if (p.y > this.h + m) p.y -= this.h + 2 * m
      p.g.position.set(p.x + Math.sin(t * 1.3 + p.phase) * spec.sway, p.y)
      p.g.alpha = 1 - spec.twinkle * (0.5 + 0.5 * Math.sin(t * 2.4 + p.phase * 3))
      if (spec.spin) p.g.rotation = t * spec.spin + p.phase
    }
    if (this.kind === 'focusline' && this.lines) {
      const step = Math.floor(t / 0.08)
      const r = rng(1000 + step)
      const g = this.lines.clear()
      const cx = this.w / 2
      const cy = this.h / 2
      for (let i = 0; i < 90; i++) {
        const a = r() * Math.PI * 2
        const inner = 330 + r() * 120
        const outer = 900
        const w = 0.006 + r() * 0.012
        g.poly([
          cx + Math.cos(a - w) * outer,
          cy + Math.sin(a - w) * outer,
          cx + Math.cos(a) * inner,
          cy + Math.sin(a) * inner,
          cx + Math.cos(a + w) * outer,
          cy + Math.sin(a + w) * outer
        ]).fill({ color: 0xffffff, alpha: 0.75 })
      }
    }
    if (this.noise) {
      const step = Math.floor(t / 0.05)
      const r = rng(77 + step)
      this.noise.scale.set(4.2)
      this.noise.position.set(-r() * 160, -r() * 90)
    }
    if (this.kind === 'tvnoise' && this.lines) {
      const g = this.lines.clear()
      for (let y = 0; y < this.h; y += 4) g.rect(0, y, this.w, 1.5).fill({ color: 0x000000, alpha: 0.25 })
      const band = ((t * 220) % (this.h + 80)) - 40
      g.rect(0, band, this.w, 40).fill({ color: 0xffffff, alpha: 0.06 })
    }
    if (this.kind === 'mist' && this.glow) {
      const g = this.glow.clear()
      for (let i = 0; i < 6; i++) {
        const x = ((i * 260 + t * (18 + i * 4)) % (this.w + 600)) - 300
        g.ellipse(x, 220 + i * 70, 340, 90).fill({ color: 0xffffff, alpha: 0.09 })
      }
    }
    if (this.kind === 'fire' && this.glow) {
      this.glow.alpha = 0.75 + 0.25 * Math.sin(t * 9) * Math.sin(t * 5.3 + 1)
    }
  }
}
