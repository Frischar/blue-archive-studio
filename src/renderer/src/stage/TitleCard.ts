import { Container, Graphics, NineSliceSprite, Sprite, Text, TextStyle } from 'pixi.js'
import { evalKeys, titleClip, titleTextures } from './officialAnim'
import { FONT, FONT_BOLD } from './fonts'

// 官方剧情标题卡：UIScenarioNew 的 Title 布局 + UIAni_Scenario_Title 关键帧；NGUI 单位（画面高 1440，y 向上），按舞台高度缩放

const TITLE_COLOR = 0x2b3d52
const NUMBER_COLOR = 0x3d5068

export class TitleCard extends Container {
  private parts = new Map<string, Container>()

  static available(): boolean {
    return titleClip !== null
  }

  constructor(text: string, subtitle: string | null, w: number, h: number) {
    super()
    const root = new Container()
    root.position.set(w / 2, h / 2)
    root.scale.set(h / 1440)
    this.addChild(root)

    const dim = new Graphics().rect(-w * 2, -h * 2, w * 4, h * 4).fill(0x1b1d1f)
    dim.alpha = 0.9
    const deco = new NineSliceSprite({ texture: titleTextures.frame!, leftWidth: 84, rightWidth: 84, topHeight: 86, bottomHeight: 82 })
    deco.width = 2860
    deco.height = 1340
    deco.position.set(-1430, -670)
    const decoWrap = new Container()
    decoWrap.addChild(deco)

    const bg = new Container()
    bg.position.set(0, -15)
    const band = new Container()
    band.position.set(0, 15)
    band.addChild(new Graphics().rect(-1424, -200, 2848, 400).fill(0xffffff))
    const pattern = new Container()
    pattern.position.set(-50, 18)
    const left = new Sprite(titleTextures.deco!)
    left.anchor.set(0, 0.5)
    left.width = 1408
    left.height = 400
    left.position.set(-1374, -3)
    left.alpha = 0.9
    const right = new Sprite(titleTextures.deco!)
    right.anchor.set(0, 0.5)
    right.width = -1409
    right.height = 400
    right.position.set(1475, -3)
    right.alpha = 0.9
    pattern.addChild(left, right)

    const labels = new Container()
    labels.position.set(0, 15)
    const number = new Container()
    number.position.set(0, -123)
    if (subtitle) {
      const n = new Text({ text: subtitle, style: new TextStyle({ fontFamily: FONT, fontSize: 64, fill: NUMBER_COLOR }) })
      n.anchor.set(0.5)
      const line = new Graphics().rect(-82, 44, 164, 10).fill({ color: 0xffe401, alpha: 0.9 })
      number.addChild(n, line)
    }
    const titleWrap = new Container()
    titleWrap.position.set(0, 42)
    const title = new Text({ text, style: new TextStyle({ fontFamily: FONT_BOLD, fontSize: 115, fill: TITLE_COLOR, letterSpacing: -1 }) })
    title.anchor.set(0.5)
    if (title.width > 2600) title.scale.set(2600 / title.width)
    titleWrap.addChild(title)
    labels.addChild(number, titleWrap)
    bg.addChild(band, pattern, labels)
    root.addChild(dim, decoWrap, bg)

    this.parts.set('Dim', dim)
    this.parts.set('Deco', decoWrap)
    this.parts.set('BG', bg)
    this.parts.set('BG/BG_Title', band)
    this.parts.set('BG/Pattern', pattern)
    this.parts.set('BG/LabelSet', labels)
    this.parts.set('BG/LabelSet/Label_Number', number)
    this.parts.set('BG/LabelSet/Phonetic', titleWrap)
    this.seek(0)
  }

  seek(t: number): void {
    const clip = titleClip
    if (!clip) return
    const at = Math.min(t, clip.length)
    for (const cv of clip.curves) {
      const c = this.parts.get(cv.path)
      if (!c) continue
      if (cv.prop === 'scale') c.scale.set(evalKeys(cv.x!, at), evalKeys(cv.y!, at))
      else if (cv.prop === 'mColor.a') c.alpha = evalKeys(cv.k!, at)
      else if (cv.prop === 'm_IsActive') c.visible = evalKeys(cv.k!, at) > 0.5
    }
  }
}
