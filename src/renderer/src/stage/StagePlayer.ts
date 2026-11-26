import { Application, Assets, Container, FillGradient, Graphics, SplitText, Sprite, Text, TextStyle, Texture } from 'pixi.js'
import { MeshAttachment, RegionAttachment, Spine } from '@esotericsoftware/spine-pixi-v8'
import { assetUrl, getBackground, getCharacter, getEmoticon, type BackgroundAsset } from '../assets/manifest'
import { castColor, castName, castSchool } from '../episode/cast'
import type { StageState } from './stageState'
import { FONT, FONT_BOLD } from './fonts'
import { StageFx } from './StageFx'
import { BgFx } from './BgFx'
import { BG_FX, type BgFx as BgFxKind } from '../../../shared/effects'
import { EmoticonView, OFFICIAL_MOTION, emoticonSounds, hasAnimatedEmoticon, motionLength, preloadEmoticon, samplePose } from './officialAnim'
import { CHAR_FADE, TYPE_SPEED, type MoveStyle, type StoryNode } from '../episode/types'

export const STAGE_W = 1280
export const STAGE_H = 720


const CHOICE_W = 620
const CHOICE_H = 68
const CHOICE_STEP = 85
const CHOICE_CENTER_Y = 270
const CHOICE_TEXT_W = 534
// 长选项整组加宽的上限，再长就缩字
const CHOICE_MAX_W = 960
const CHOICE_PAD = CHOICE_W - CHOICE_TEXT_W
const CHOICE_MIN_FONT = 20
const CHOICE_FONT = 28
const CHOICE_TEXT = 0x29415a
const CHOICE_HIGHLIGHT = 0xfff495
const CHOICE_INACTIVE = 0.7
const CHOICE_SKEW = (10 * Math.PI) / 180
const CHOICE_DECO_W = 164
// 官方 UIQuestionSelectionElement：选中的放大到 1.12（0.35 秒），整组淡出（0.55 秒）
const CHOICE_PRESS_SCALE = 1.12
const CHOICE_SCALE_SEC = 0.35
export const CHOICE_FADE_SEC = 0.55
const CHOICE_IN_SEC = 0.2
const CHOICE_IN_STAGGER = 0.05

// 按钮两端的冰蓝色渐隐
const choiceDeco = (from: number, to: number): FillGradient =>
  new FillGradient({
    type: 'linear',
    start: { x: 0, y: 0 },
    end: { x: 1, y: 0 },
    colorStops: [
      { offset: 0, color: `rgba(223,247,255,${0.85 * to})` },
      { offset: 1, color: `rgba(223,247,255,${0.85 * from})` }
    ]
  })

// 每类节点放完后再停留的秒数（预览自动播放与渲染共用）
export const HOLD_SEC: Record<StoryNode['type'], number> = { message: 1.2, view: 0.8, music: 0.6, video: 2, choice: 1.5 }

export const SLOT_X: Record<number, number> = { 1: 200, 2: 420, 3: 640, 4: 860, 5: 1080 }

// 立绘统一缩放（和官方一样，所有角色同一比例，个子小的就矮）：骨架单位 → 舞台像素。
// 按官方截图量的：普通身高的角色光环顶在画面约 19% 处，画面下边切在大腿中部
const SPINE_SCALE = 0.415
const SPINE_ORIGIN_Y = STAGE_H
const DIM_TINT = 0x6e6e6e

// 官方 UI 坐标（1920×1080，y 向上）→ 舞台像素
const UI_UNIT = STAGE_H / 1080
// 气泡：官方预制体单位 → 舞台像素；锚点相对角色头顶的位置（按官方截图量出来的）
const EMO_SCALE = 0.42
const EMO_DX = -110
const EMO_DY = 70

// 镜头坐标（官方 #zmc 的单位）→ 舞台像素：官方全景的镜头半高是 3160，坐标和它同一套单位
const CAM_UNIT = STAGE_H / 2 / 3160

const ENTER_SEC = 0.3
const MOVE_SEC = 0.4
const CLOSEUP_SCALE = 1.12

function colorFromName(name: string): number {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const hue = h % 360
  const s = 0.35
  const l = 0.32
  const k = (n: number): number => (n + hue / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number): number => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255)
}

function cssColorToNum(css: string): number {
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.fillStyle = css
  return parseInt(ctx.fillStyle.replace('#', ''), 16)
}

const easeOut = (x: number): number => 1 - Math.pow(1 - x, 3)
const easeInOut = (x: number): number => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

interface MotionRun {
  clip: string | null
  kind: string
  t: number
  length: number
  amp: number
}

interface Actor {
  id: string
  root: Container
  body: Container
  spine: Spine | null
  placeholder: Container | null
  expression: string | null
  headTop: number
  x: number
  fromX: number
  toX: number
  moveT: number
  moveDur: number
  alpha: number
  fromAlpha: number
  toAlpha: number
  fadeT: number
  fadeDur: number
  leaving: boolean
  motions: MotionRun[]
  zoom: number
  zoomTo: number
  shape: 'black' | 'sig' | null
  dim: boolean
  emotes: Container[]
}

const loadedSpine = new Set<string>()

function resolveExpression(spine: Spine, expr: string | null | undefined): string | null {
  if (!expr) return null
  const data = spine.skeleton.data
  if (data.findAnimation(expr)) return expr
  const num = /^(\d+)/.exec(expr)?.[1]
  if (!num) return null
  if (data.findAnimation(num)) return num
  const pre = data.animations.find((a) => a.name.startsWith(`${num}_`))
  return pre ? pre.name : null
}

async function ensureSpine(id: string): Promise<boolean> {
  if (loadedSpine.has(id)) return true
  const c = getCharacter(id)
  if (!c) return false
  try {
    Assets.add({ alias: `${id}-skel`, src: assetUrl(c.files.skel) })
    Assets.add({ alias: `${id}-atlas`, src: assetUrl(c.files.atlas) })
    await Assets.load([`${id}-skel`, `${id}-atlas`])
    loadedSpine.add(id)
    return true
  } catch (e) {
    console.warn(`立绘加载失败：${id}`, e)
    return false
  }
}

async function ensureBgSpine(bg: BackgroundAsset): Promise<boolean> {
  if (!bg.spine) return false
  if (loadedSpine.has(`bg:${bg.id}`)) return true
  try {
    Assets.add({ alias: `bg:${bg.id}-skel`, src: assetUrl(bg.spine.skel) })
    Assets.add({ alias: `bg:${bg.id}-atlas`, src: assetUrl(bg.spine.atlas) })
    await Assets.load([`bg:${bg.id}-skel`, `bg:${bg.id}-atlas`])
    loadedSpine.add(`bg:${bg.id}`)
    return true
  } catch (e) {
    console.warn(`动态背景加载失败：${bg.id}`, e)
    return false
  }
}

// 背景比舞台多铺 5%，震屏平移时边缘不露黑
const BG_OVERSCAN = 1.05

// 动态背景的底图范围：优先名字带 BG / Back 的最大部件，没有就取最大的部件。
// 底图和静态背景同比例（约 1.42:1），按它铺满舞台；外圈的暗角、粒子超出画面不算
function backdropRect(sp: Spine): { x: number; y: number; w: number; h: number } | null {
  let best: { x: number; y: number; w: number; h: number; area: number; named: boolean } | null = null
  for (const slot of sp.skeleton.drawOrder) {
    const a = slot.getAttachment()
    let v: number[] = []
    if (a instanceof RegionAttachment) {
      v = new Array(8)
      a.computeWorldVertices(slot, v, 0, 2)
    } else if (a instanceof MeshAttachment) {
      v = new Array(a.worldVerticesLength)
      a.computeWorldVertices(slot, 0, a.worldVerticesLength, v, 0, 2)
    } else continue
    const xs = v.filter((_, i) => i % 2 === 0)
    const ys = v.filter((_, i) => i % 2 === 1)
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    const w = Math.max(...xs) - x
    const h = Math.max(...ys) - y
    const named = /(^|\/)(bg|back)/i.test(`${slot.data.name}/${a.name}`)
    if (!best || (named && !best.named) || (named === best.named && w * h > best.area)) best = { x, y, w, h, area: w * h, named }
  }
  return best
}

async function loadTexture(path: string | undefined): Promise<Texture | null> {
  if (!path) return null
  try {
    return await Assets.load<Texture>(assetUrl(path))
  } catch (e) {
    console.warn(`图片加载失败：${path}`, e)
    return null
  }
}

// 舞台播放器：把状态画出来并按 update(dt) 推进动画；预览接 Pixi ticker，渲染用固定步长；声音通过 onSound 报出
export class StagePlayer {
  private bgLayer = new Container()
  private charLayer = new Container()
  private world = new Container()
  private camera = new Container()
  private cam = { x: 0, y: 0, zoom: 1 }
  private camFrom = { x: 0, y: 0, zoom: 1 }
  private camTo = { x: 0, y: 0, zoom: 1 }
  private camT = 0
  private camDur = 0
  private uiLayer = new Container()
  private fxLayer = new Container()
  private fx = new StageFx(this.world, this.bgLayer, this.fxLayer, STAGE_W, STAGE_H)
  private fadeOverlay = new Graphics().rect(0, 0, STAGE_W, STAGE_H).fill(0x000000)
  private bgfxLayer = new Container()
  private bgfx = new BgFx(this.bgLayer, this.bgfxLayer, STAGE_W, STAGE_H)

  private actors = new Map<string, Actor>()
  private shownBg: string | null | undefined = undefined
  private bgSpine: Spine | null = null
  private showToken = 0

  private bodyText: SplitText | null = null
  private typed = 0
  private fadeLeft = 0
  private fadeTotal = 0.5
  private doneFor = 0
  private toast: Container | null = null
  private loading = false
  private dialogShown = false
  shownNodeId: string | null = null
  onSound: ((id: string) => void) | null = null

  constructor(app: Application, private readonly opts: { showMusicToast?: boolean } = {}) {
    this.world.addChild(this.bgLayer, this.charLayer, this.bgfxLayer)
    this.camera.addChild(this.world)
    app.stage.addChild(this.camera, this.uiLayer, this.fxLayer, this.fadeOverlay)
    this.fadeOverlay.alpha = 0
  }

  // continuing：是不是顺着上一句播下来的；不是（跳着选）就不放入场、换位这些过渡，上一句留下的特效也清掉
  async show(state: StageState, prevBg: string | null, nodeId: string | null, continuing = false): Promise<void> {
    const token = ++this.showToken
    this.loading = true
    this.doneFor = 0
    const replay = nodeId !== null && nodeId === this.shownNodeId
    this.shownNodeId = nodeId

    const bgAsset = state.bg ? getBackground(state.bg) : undefined
    const staticEmotes = [...state.emotes.values()].filter((id) => !hasAnimatedEmoticon(id))
    const [bgTex, ...emoTex] = await Promise.all([
      this.shownBg === state.bg ? Promise.resolve(null) : bgAsset?.spine ? ensureBgSpine(bgAsset).then(() => null) : loadTexture(bgAsset?.path),
      ...staticEmotes.map((id) => loadTexture(getEmoticon(id)?.path)),
      ...[...state.emotes.values()].filter(hasAnimatedEmoticon).map(preloadEmoticon),
      ...[...state.slots.values(), ...state.leaving.map((l) => l.id)].map(ensureSpine)
    ])
    if (token !== this.showToken) return
    const staticTex = new Map(staticEmotes.map((id, i) => [id, emoTex[i] as Texture | null]))

    const animate = continuing && !replay
    if (this.shownBg !== state.bg) this.drawBackground(state, bgTex as Texture | null, bgAsset)
    this.drawCharacters(state, animate, staticTex)
    const hadDialog = this.dialogShown
    this.drawUi(state)
    this.drawChoice(state)

    if (replay || !continuing || state.changed === 'view') this.fx.clear()
    else this.fx.finishBlocking()
    this.fx.setTone(state.tone)
    this.fx.start(state.effects)
    this.camTo = state.camera
    if (animate && state.cameraSec) {
      this.camFrom = { ...this.cam }
      this.camT = 0
      this.camDur = state.cameraSec
    } else {
      this.cam = { ...state.camera }
      this.camDur = 0
    }
    this.applyCamera()

    if (!animate) this.bgfx.clear()
    this.bgfx.set(state.bgfx && (BG_FX as readonly string[]).includes(state.bgfx) ? (state.bgfx as BgFxKind) : null)

    if (state.sound) this.onSound?.(state.sound)
    if (state.message && !hadDialog) this.onSound?.('UI_Dialog_Bubble')

    this.doneFor = 0
    this.loading = false
    const bgChanged = state.changed === 'view' && state.bg !== prevBg
    this.fadeTotal = state.transitionSec || 0.5
    this.fadeLeft = bgChanged && state.transition === 'fade' ? this.fadeTotal : 0
    this.fadeOverlay.alpha = this.fadeLeft > 0 ? 1 : 0
  }

  // 倍速：只影响打字、句末停留和 wait 停顿，动作和特效保持原速
  get speed(): number {
    return this.fx.speed
  }
  set speed(v: number) {
    this.fx.speed = v
  }

  update(dt: number): void {
    for (const a of this.actors.values()) this.updateActor(a, dt)
    this.bgSpine?.update(dt)
    if (this.camDur > 0 && this.camT < this.camDur) {
      this.camT = Math.min(this.camDur, this.camT + dt)
      const k = easeInOut(this.camT / this.camDur)
      this.cam = {
        x: this.camFrom.x + (this.camTo.x - this.camFrom.x) * k,
        y: this.camFrom.y + (this.camTo.y - this.camFrom.y) * k,
        zoom: this.camFrom.zoom + (this.camTo.zoom - this.camFrom.zoom) * k
      }
      this.applyCamera()
    }
    this.fx.update(dt)
    this.bgfx.update(dt)
    this.updateChoice(dt)
    if (this.fadeLeft > 0) {
      this.fadeLeft = Math.max(0, this.fadeLeft - dt)
      this.fadeOverlay.alpha = this.fadeLeft / this.fadeTotal
    }
    if (this.bodyText && this.typed < this.typeEnd() && !this.fx.blocking()) {
      this.typed = Math.min(this.typeEnd(), this.typed + dt * TYPE_SPEED * this.speed)
      this.revealChars()
    }
    if (this.toast) {
      this.toast.alpha = Math.max(0, this.toast.alpha - dt * 0.4)
    }
    if (!this.isBusy()) this.doneFor += dt * this.speed
  }

  private applyCamera(): void {
    const z = Math.max(1, this.cam.zoom)
    const halfW = STAGE_W / 2 / z
    const halfH = STAGE_H / 2 / z
    const cx = Math.min(STAGE_W - halfW, Math.max(halfW, STAGE_W / 2 + this.cam.x * CAM_UNIT))
    const cy = Math.min(STAGE_H - halfH, Math.max(halfH, STAGE_H / 2 - this.cam.y * CAM_UNIT))
    this.camera.pivot.set(cx, cy)
    this.camera.position.set(STAGE_W / 2, STAGE_H / 2)
    this.camera.scale.set(z)
  }

  isBusy(): boolean {
    return this.loading || this.fadeLeft > 0 || this.fx.blocking() || (this.bodyText !== null && this.typed < this.typeEnd())
  }

  finishNow(): void {
    this.choiceAge = Infinity
    this.fadeLeft = 0
    this.fadeOverlay.alpha = 0
    this.fx.finishBlocking()
    if (this.bodyText) {
      this.typed = this.typeEnd()
      this.revealChars()
    }
  }

  private typeEnd(): number {
    return (this.bodyText?.chars.length ?? 0) + CHAR_FADE
  }

  private dragX: { id: string; x: number } | null = null
  dragPreview(id: string | null, x = 0): void {
    this.dragX = id ? { id, x } : null
  }

  private textHidden = false
  setTextHidden(hidden: boolean): void {
    this.textHidden = hidden
    if (this.bodyText) this.bodyText.visible = !hidden
  }

  private revealChars(): void {
    this.bodyText?.chars.forEach((c, i) => {
      c.alpha = Math.max(0, Math.min(1, (this.typed - i) / CHAR_FADE))
    })
  }

  get isLoading(): boolean {
    return this.loading
  }

  get idleSeconds(): number {
    return this.doneFor
  }

  private drawBackground(state: StageState, tex: Texture | null, asset: BackgroundAsset | undefined): void {
    this.bgLayer.removeChildren().forEach((c) => c.destroy())
    this.bgSpine = null
    this.shownBg = state.bg
    if (!state.bg) {
      this.bgLayer.addChild(new Graphics().rect(0, 0, STAGE_W, STAGE_H).fill(0x101012))
      return
    }
    if (asset?.spine && loadedSpine.has(`bg:${asset.id}`)) {
      const sp = Spine.from({ skeleton: `bg:${asset.id}-skel`, atlas: `bg:${asset.id}-atlas`, autoUpdate: false })
      const data = sp.skeleton.data
      const anim = data.findAnimation(asset.spine.animation) ?? data.animations.find((a) => /^idle/i.test(a.name)) ?? data.animations[0]
      if (anim) sp.state.setAnimation(0, anim.name, true)
      sp.update(0)
      const r = backdropRect(sp)
      const b = r ? { x: r.x, y: r.y, width: r.w, height: r.h } : sp.getLocalBounds()
      const scale = Math.max(STAGE_W / b.width, STAGE_H / b.height) * BG_OVERSCAN
      sp.scale.set(scale)
      sp.position.set(STAGE_W / 2 - (b.x + b.width / 2) * scale, STAGE_H / 2 - (b.y + b.height / 2) * scale)
      this.bgLayer.addChild(sp)
      this.bgSpine = sp
      return
    }
    if (tex) {
      const s = new Sprite(tex)
      const scale = Math.max(STAGE_W / tex.width, STAGE_H / tex.height) * BG_OVERSCAN
      s.scale.set(scale)
      s.position.set((STAGE_W - tex.width * scale) / 2, (STAGE_H - tex.height * scale) / 2)
      this.bgLayer.addChild(s)
      return
    }
    const g = new Graphics().rect(0, 0, STAGE_W, STAGE_H).fill(colorFromName(state.bg))
    for (let x = -STAGE_H; x < STAGE_W; x += 80) {
      g.moveTo(x, STAGE_H).lineTo(x + STAGE_H, 0).stroke({ width: 18, color: 0xffffff, alpha: 0.035 })
    }
    const label = new Text({
      text: `缺背景素材：${state.bg}`,
      style: new TextStyle({ fontFamily: FONT, fontSize: 22, fill: 0xffffff })
    })
    label.alpha = 0.6
    label.position.set(28, 22)
    this.bgLayer.addChild(g, label)
  }

  private createActor(id: string): Actor {
    const root = new Container()
    const body = new Container()
    body.pivot.set(0, STAGE_H)
    body.position.set(0, STAGE_H)
    root.addChild(body)

    let spine: Spine | null = null
    let placeholder: Container | null = null
    let headTop = 140
    if (loadedSpine.has(id)) {
      spine = Spine.from({ skeleton: `${id}-skel`, atlas: `${id}-atlas`, autoUpdate: false })
      if (spine.skeleton.data.findAnimation('Idle_01')) spine.state.setAnimation(0, 'Idle_01', true)
      spine.update(0)
      spine.scale.set(SPINE_SCALE)
      spine.position.set(0, SPINE_ORIGIN_Y)
      const b = spine.skeleton.getBoundsRect()
      headTop = SPINE_ORIGIN_Y + b.y * SPINE_SCALE
      body.addChild(spine)
    } else {
      placeholder = this.placeholderActor(id)
      headTop = 210
      body.addChild(placeholder)
    }
    return {
      id,
      root,
      body,
      spine,
      placeholder,
      expression: null,
      headTop,
      x: 0,
      fromX: 0,
      toX: 0,
      moveT: 0,
      moveDur: 0,
      alpha: 1,
      fromAlpha: 1,
      toAlpha: 1,
      fadeT: 0,
      fadeDur: 0,
      leaving: false,
      motions: [],
      zoom: 1,
      zoomTo: 1,
      shape: null,
      dim: false,
      emotes: []
    }
  }

  private moveActor(a: Actor, toX: number, dur: number, fromX = a.x): void {
    a.fromX = fromX
    a.toX = toX
    a.moveT = 0
    a.moveDur = dur
    a.x = dur > 0 ? fromX : toX
  }

  private fadeActor(a: Actor, to: number, dur: number, from = a.alpha): void {
    a.fromAlpha = from
    a.toAlpha = to
    a.fadeT = 0
    a.fadeDur = dur
    a.alpha = dur > 0 ? from : to
  }

  private enterFrom(style: MoveStyle, toX: number): { x: number; alpha: number; dur: number } {
    if (style === 'left') return { x: -240, alpha: 1, dur: MOVE_SEC }
    if (style === 'right') return { x: STAGE_W + 240, alpha: 1, dur: MOVE_SEC }
    if (style === 'instant') return { x: toX, alpha: 1, dur: 0 }
    return { x: toX, alpha: 0, dur: ENTER_SEC }
  }

  private drawCharacters(state: StageState, animate: boolean, staticTex: Map<string, Texture | null>): void {
    const msg = state.message
    const highlight = msg ? (msg.highlight ?? msg.speaker) : null
    const onStage = new Map([...state.slots].map(([slot, id]) => [id, slot]))

    for (const [id, a] of this.actors) {
      if (onStage.has(id)) continue
      const how = state.leaving.find((l) => l.id === id)?.style ?? 'fade'
      if (animate && !a.leaving && how !== 'instant') {
        a.leaving = true
        if (how === 'left') this.moveActor(a, -240, MOVE_SEC)
        else if (how === 'right') this.moveActor(a, STAGE_W + 240, MOVE_SEC)
        else this.fadeActor(a, 0, ENTER_SEC)
      } else if (!animate || how === 'instant') {
        this.removeActor(a)
      }
    }

    for (const [id, slot] of onStage) {
      const toX = SLOT_X[slot]
      let a = this.actors.get(id)
      const entering = state.entering.get(id)
      if (!a || a.leaving) {
        if (a) this.removeActor(a)
        a = this.createActor(id)
        this.actors.set(id, a)
        this.charLayer.addChild(a.root)
        const from = animate && entering ? this.enterFrom(entering.style, toX) : { x: toX, alpha: 1, dur: 0 }
        this.moveActor(a, toX, from.x === toX ? 0 : from.dur, from.x)
        this.fadeActor(a, 1, from.alpha === 1 ? 0 : from.dur, from.alpha)
      } else if (a.toX !== toX) {
        this.moveActor(a, toX, animate ? MOVE_SEC : 0)
      }

      const face = msg?.speaker === id && msg.expression ? msg.expression : (state.faces.get(id) ?? null)
      if (a.spine) {
        const expr = resolveExpression(a.spine, face)
        if (expr !== a.expression) {
          a.expression = expr
          if (expr) a.spine.state.setAnimation(1, expr, true)
          else a.spine.state.setEmptyAnimation(1, 0.1)
        }
      }

      a.dim = highlight !== null && highlight !== id
      a.shape = state.shapes.get(id) ?? null
      this.applyTint(a)

      const acts = state.acts.get(id) ?? []
      a.zoomTo = state.closeups.has(id) ? CLOSEUP_SCALE : 1
      if (!animate) a.zoom = a.zoomTo
      a.motions = []
      for (const m of acts) this.queueMotion(a, m)
      if (!animate) a.motions = []

      for (const e of a.emotes) e.destroy({ children: true })
      a.emotes = []
      const emo = state.emotes.get(id)
      if (emo) this.addEmote(a, emo, staticTex.get(emo) ?? null, animate)
    }

    const order = [...this.actors.values()].sort((p, q) => p.toX - q.toX)
    order.forEach((a, i) => (a.root.zIndex = i))
    this.charLayer.sortableChildren = true
    for (const a of this.actors.values()) this.updateActor(a, 0)
  }

  private removeActor(a: Actor): void {
    a.root.destroy({ children: true })
    this.actors.delete(a.id)
  }

  private applyTint(a: Actor): void {
    const tint = a.shape === 'black' ? 0x000000 : a.shape === 'sig' ? 0x1a1f33 : a.dim ? DIM_TINT : 0xffffff
    if (a.spine) a.spine.tint = tint
    if (a.placeholder) a.placeholder.tint = tint
  }

  private queueMotion(a: Actor, name: string): void {
    const clip = OFFICIAL_MOTION[name]
    if (clip) {
      a.motions.push({ clip, kind: name, t: 0, length: motionLength(clip), amp: 1 })
    } else if (name === 'hophop') {
      const len = motionLength(OFFICIAL_MOTION.jump)
      a.motions.push({ clip: OFFICIAL_MOTION.jump, kind: name, t: 0, length: len, amp: 0.55 })
      a.motions.push({ clip: OFFICIAL_MOTION.jump, kind: name, t: 0, length: len, amp: 0.55 })
    } else if (name === 'stiff') {
      a.motions.push({ clip: null, kind: name, t: 0, length: 0.25, amp: 1 })
    }
  }

  private addEmote(a: Actor, id: string, tex: Texture | null, withSound: boolean): void {
    if (hasAnimatedEmoticon(id)) {
      const v = new EmoticonView(id)
      v.scale.set(EMO_SCALE)
      v.position.set(EMO_DX, a.headTop + EMO_DY)
      a.body.addChild(v)
      a.emotes.push(v)
      if (withSound) for (const s of emoticonSounds(id)) this.onSound?.(s)
      return
    }
    if (!tex) return
    const s = new Sprite(tex)
    s.scale.set(110 / Math.max(tex.width, tex.height))
    s.anchor.set(0.5, 1)
    s.position.set(80, a.headTop + 60)
    const holder = new Container()
    holder.addChild(s)
    a.body.addChild(holder)
    a.emotes.push(holder)
  }

  private updateActor(a: Actor, dt: number): void {
    a.spine?.update(dt)
    if (a.moveDur > 0 && a.moveT < a.moveDur) {
      a.moveT = Math.min(a.moveDur, a.moveT + dt)
      a.x = a.fromX + (a.toX - a.fromX) * easeInOut(a.moveT / a.moveDur)
    } else {
      a.x = a.toX
    }
    if (a.fadeDur > 0 && a.fadeT < a.fadeDur) {
      a.fadeT = Math.min(a.fadeDur, a.fadeT + dt)
      a.alpha = a.fromAlpha + (a.toAlpha - a.fromAlpha) * (a.fadeT / a.fadeDur)
    } else {
      a.alpha = a.toAlpha
    }
    if (a.leaving && a.moveT >= a.moveDur && a.fadeT >= a.fadeDur) {
      this.removeActor(a)
      return
    }
    a.zoom += (a.zoomTo - a.zoom) * Math.min(1, dt * 10)

    let dx = 0
    let dy = 0
    let sy = 1
    let rot = 0
    const m = a.motions[0]
    if (m) {
      m.t += dt
      if (m.clip) {
        const p = samplePose(m.clip, Math.min(m.t, m.length))
        dx = p.x * UI_UNIT * m.amp
        dy = -p.y * UI_UNIT * m.amp
        sy = p.scaleY
        rot = -p.rotation
      } else if (m.kind === 'stiff') {
        dy = -14 * Math.sin(Math.PI * Math.min(1, m.t / m.length))
      }
      if (m.t >= m.length && !m.kind.startsWith('falldown')) a.motions.shift()
    }
    a.root.position.set(this.dragX?.id === a.id ? this.dragX.x : a.x, 0)
    a.root.alpha = a.alpha
    a.body.position.set(dx, STAGE_H + dy)
    a.body.scale.set(a.zoom, a.zoom * sy)
    a.body.rotation = rot

    for (const e of a.emotes) if (e instanceof EmoticonView) e.update(dt)
  }

  private placeholderActor(id: string): Container {
    const c = new Container()
    const top = 210
    const color = cssColorToNum(castColor(id))
    c.addChild(
      new Graphics()
        .roundRect(-115, top + 150, 230, STAGE_H - top - 110, 90)
        .fill(color)
        .circle(0, top + 70, 78)
        .fill(color)
    )
    const name = new Text({
      text: `${castName(id)}\n缺立绘`,
      style: new TextStyle({ fontFamily: FONT_BOLD, fontSize: 24, fill: 0xffffff, align: 'center' })
    })
    name.anchor.set(0.5)
    name.position.set(0, top + 70)
    c.addChild(name)
    return c
  }

  private choiceAge = 0
  private choicePress: { i: number; t: number } | null = null
  private choiceButtons: { x: number; y: number; w: number; h: number; box: Container; label: Text; fill: Graphics }[] = []

  // 选项按钮画在舞台上，导出的视频里也有；上一句台词直接显示完整。比例、颜色取自官方 UIQuestionSelectionElement，整体比原尺寸缩小到 0.83
  private drawChoice(state: StageState): void {
    this.choiceButtons = []
    this.choiceAge = 0
    this.choicePress = null
    const options = state.choice?.options ?? []
    if (!options.length) return
    if (this.bodyText) {
      this.typed = this.typeEnd()
      this.revealChars()
    }
    const text = (s: string, size: number, wrapWidth: number | null): Text =>
      new Text({
        text: s,
        style: new TextStyle({
          fontFamily: FONT,
          fontSize: size,
          fontWeight: '500',
          fill: CHOICE_TEXT,
          align: 'center',
          lineHeight: size * 1.25,
          ...(wrapWidth ? { wordWrap: true, breakWords: true, wordWrapWidth: wrapWidth } : {})
        })
      })
    // 官方宽度固定、放不下就缩字；这里先按最长的一句整组加宽（到上限为止），再缩字，最后才换行
    const longest = Math.max(
      ...options.map((o) => {
        const t = text(o.text, CHOICE_FONT, null)
        const w = t.width
        t.destroy()
        return w
      })
    )
    const boxW = Math.min(CHOICE_MAX_W, Math.max(CHOICE_W, Math.ceil(longest) + CHOICE_PAD))
    const textW = boxW - CHOICE_PAD
    const labels = options.map((o) => {
      let size = CHOICE_FONT
      let t = text(o.text, size, null)
      while (t.width > textW && size > CHOICE_MIN_FONT) {
        t.destroy()
        size -= 2
        t = text(o.text, size, null)
      }
      if (t.width <= textW) return t
      // 缩到最小一行也放不下：换行，按高度再缩
      t.destroy()
      size = CHOICE_FONT
      t = text(o.text, size, textW)
      while (t.height > CHOICE_H && size > CHOICE_MIN_FONT) {
        t.destroy()
        size -= 2
        t = text(o.text, size, textW)
      }
      return t
    })
    const total = CHOICE_STEP * (options.length - 1) + CHOICE_H
    let y = Math.max(24, CHOICE_CENTER_Y - total / 2)
    const x = (STAGE_W - boxW) / 2
    for (const label of labels) {
      const box = new Container()
      box.position.set(STAGE_W / 2, y + CHOICE_H / 2)
      box.skew.x = -CHOICE_SKEW
      const half = boxW / 2
      const shadow = new Graphics().roundRect(-half, -CHOICE_H / 2 + 4, boxW, CHOICE_H, 5).fill({ color: 0x14283c, alpha: 0.35 })
      const fill = new Graphics().roundRect(-half, -CHOICE_H / 2, boxW, CHOICE_H, 5).fill(0xffffff)
      const sideL = new Graphics().rect(-half + 3, -CHOICE_H / 2 + 6, CHOICE_DECO_W, CHOICE_H - 12).fill(choiceDeco(0, 1))
      const sideR = new Graphics().rect(half - 3 - CHOICE_DECO_W, -CHOICE_H / 2 + 6, CHOICE_DECO_W, CHOICE_H - 12).fill(choiceDeco(1, 0))
      box.addChild(shadow, fill, sideL, sideR)
      label.anchor.set(0.5)
      label.position.set(STAGE_W / 2, y + CHOICE_H / 2 - 1)
      this.uiLayer.addChild(box, label)
      box.alpha = label.alpha = 0
      this.choiceButtons.push({ x, y, w: boxW, h: CHOICE_H, box, label, fill })
      y += CHOICE_STEP
    }
  }

  // 依次淡入；按下后选中的放大，整组淡出
  private updateChoice(dt: number): void {
    if (!this.choiceButtons.length) return
    this.choiceAge += dt
    const press = this.choicePress
    if (press) press.t += dt
    const fade = press ? 1 - Math.min(1, press.t / CHOICE_FADE_SEC) : 1
    const grow = press ? 1 + (CHOICE_PRESS_SCALE - 1) * Math.min(1, press.t / CHOICE_SCALE_SEC) : 1
    this.choiceButtons.forEach((b, k) => {
      const shown = Math.min(1, Math.max(0, (this.choiceAge - k * CHOICE_IN_STAGGER) / CHOICE_IN_SEC))
      const scale = (0.96 + 0.04 * shown) * (press?.i === k ? grow : 1)
      b.box.alpha = b.label.alpha = shown * fade * (press && press.i !== k ? CHOICE_INACTIVE : 1)
      b.box.scale.set(scale)
      b.label.scale.set(scale)
    })
  }

  // 舞台坐标下点到第几个选项，没点到返回 -1
  optionAt(x: number, y: number): number {
    if (this.choicePress) return -1
    return this.choiceButtons.findIndex((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
  }

  pressOption(i: number): void {
    const b = this.choiceButtons[i]
    if (!b) return
    b.fill.clear().roundRect(-b.w / 2, -b.h / 2, b.w, b.h, 5).fill(CHOICE_HIGHLIGHT)
    this.choicePress = { i, t: 0 }
    this.onSound?.('UI_Bit_Select')
  }

  private drawUi(state: StageState): void {
    this.uiLayer.removeChildren().forEach((c) => c.destroy({ children: true }))
    this.bodyText = null
    this.toast = null
    this.typed = 0
    this.dialogShown = false

    if (state.video) {
      const v = new Container()
      v.addChild(new Graphics().rect(0, 0, STAGE_W, STAGE_H).fill(0x000000))
      const t = new Text({
        text: `▶  视频  ${state.video.src}`,
        style: new TextStyle({ fontFamily: FONT, fontSize: 34, fill: 0xffffff })
      })
      t.anchor.set(0.5)
      t.position.set(STAGE_W / 2, STAGE_H / 2)
      v.addChild(t)
      this.uiLayer.addChild(v)
      return
    }

    if (state.changed === 'music' && this.opts.showMusicToast !== false) {
      const toast = new Container()
      const text = new Text({
        text: state.bgm ? `♪  ${state.bgm}` : '♪  BGM 停止',
        style: new TextStyle({ fontFamily: FONT, fontSize: 22, fill: 0xffffff })
      })
      text.position.set(20, 10)
      toast.addChild(new Graphics().roundRect(0, 0, text.width + 40, 50, 25).fill({ color: 0x000000, alpha: 0.5 }), text)
      toast.position.set(28, 28)
      this.toast = toast
      this.uiLayer.addChild(toast)
    }

    if (state.center.length) {
      this.drawCenter(state.center)
      return
    }

    const msg = state.message
    if (!msg) return
    this.dialogShown = true

    const boxTop = 440
    const grad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(16,28,48,0)' },
        { offset: 0.4, color: 'rgba(16,28,48,0.72)' },
        { offset: 1, color: 'rgba(14,24,42,0.9)' }
      ]
    })
    this.uiLayer.addChild(new Graphics().rect(0, boxTop, STAGE_W, STAGE_H - boxTop).fill(grad))

    const left = 113
    const nameY = 538
    const shownName = msg.name ?? (msg.speaker ? castName(msg.speaker) : null)
    if (shownName) {
      const name = new Text({
        text: shownName,
        style: new TextStyle({ fontFamily: FONT_BOLD, fontSize: 34, fill: 0xffffff })
      })
      name.position.set(left, nameY)
      const school = new Text({
        text: msg.nick !== undefined ? (msg.nick ?? '') : msg.speaker ? castSchool(msg.speaker) : '',
        style: new TextStyle({ fontFamily: FONT, fontSize: 22, fill: 0x7fc7ff })
      })
      school.position.set(left + name.width + 16, nameY + 10)
      this.uiLayer.addChild(name, school)
    }
    this.uiLayer.addChild(new Graphics().rect(left, nameY + 47, STAGE_W - left * 2, 1.5).fill({ color: 0xcfd6e0, alpha: 0.6 }))

    // 空台词（比如只放倒地动作的一行）没有字可打，SplitText 也切不了空文本
    if (!msg.text.trim()) return
    this.bodyText = new SplitText({
      text: msg.text,
      style: new TextStyle({
        fontFamily: FONT,
        fontSize: Math.round(27 * (msg.size ?? 1)),
        fill: 0xffffff,
        lineHeight: Math.round(42 * Math.max(1, msg.size ?? 1)),
        wordWrap: true,
        breakWords: true,
        wordWrapWidth: STAGE_W - left * 2
      })
    })
    this.bodyText.position.set(left + 4, nameY + 66)
    this.bodyText.visible = !this.textHidden
    this.revealChars()
    this.uiLayer.addChild(this.bodyText)
  }

  private drawCenter(lines: StageState['center']): void {
    const style = new TextStyle({ fontFamily: FONT, fontSize: 30, fill: 0xffffff, align: 'center', lineHeight: 44, dropShadow: { color: 0x000000, alpha: 0.6, blur: 6, distance: 0 } })
    const fallbackGap = 56
    lines.forEach((line, i) => {
      const last = i === lines.length - 1 && line.text.trim() !== ''
      const t = last ? new SplitText({ text: line.text, style }) : new Text({ text: line.text, style })
      const x = line.at ? STAGE_W / 2 + line.at[0] * UI_UNIT : STAGE_W / 2
      const y = line.at ? STAGE_H / 2 - line.at[1] * UI_UNIT : STAGE_H / 2 + (i - (lines.length - 1) / 2) * fallbackGap
      t.position.set(x - t.width / 2, y - t.height / 2)
      this.uiLayer.addChild(t)
      if (last) {
        this.bodyText = t as SplitText
        this.revealChars()
      }
    })
  }
}
