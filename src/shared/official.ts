import type { ChoiceOption, Episode, MessageNode, StoryNode } from './episode'
import { officialBgFx, type Effect } from './effects'

// 官方剧情 → 演出节点：把逐行指令翻译成 view / music / message；未支持的指令原样记进 official 并计数。文本优先简体中文（国际服繁中转简），没有中文时用日文

export interface OfficialCast {
  spine: string | null
  name: string | null
  nick: string | null
  nameZh?: string | null
  nickZh?: string | null
}

export interface OfficialRow {
  script: string[]
  text: string
  textZh?: string | null
  sound: string | null
  bgm: string | null
  bg: { file: string; type: number } | null
  transition: { out: string; outMs: number; in: string; inMs: number } | null
  bgEffect: string | null
  voice: number | null
  // 选了第几号选项才播这一行，0 表示都播
  selection?: number
  cast: Record<string, OfficialCast>
  emo: Record<string, string | null>
}

export interface OfficialGroup {
  group: number
  title: string | null
  titleZh?: string | null
  rows: OfficialRow[]
}

export interface ImportReport {
  nodes: number
  zhLines: number
  textLines: number
  unsupported: Record<string, number>
  missing: { characters: string[]; backgrounds: string[]; bgm: string[]; sfx: string[] }
  substituted: Record<string, string>
}

// 缺背景时找同名的变体（如 BG_MainOffice → BG_MainOffice_Sunset），白天版优先，夜晚、损毁版放后
function similarBackground(name: string, all: Set<string>): string | null {
  const cands = [...all].filter((b) => b.startsWith(`${name}_`) || b.startsWith(`${name}2`))
  if (!cands.length) return null
  const rank = (b: string): number => (/Night|Erode|Fake|Black|Destroy|Broken|Ruin/i.test(b.slice(name.length)) ? 1 : 0)
  return cands.sort((a, b) => rank(a) - rank(b) || a.length - b.length)[0]
}

// 官方写的素材名和文件名有时只差大小写（BG_View_Schale_Erode / _erode）：按不分大小写找回素材里的写法
function sameName(name: string, all: Set<string>): string {
  if (all.has(name)) return name
  const low = name.toLowerCase()
  return [...all].find((x) => x.toLowerCase() === low) ?? name
}

// 官方剧情用的角色变体（ch0222nd、saori_mask 等）→ 素材里的基础立绘；换了的记进 substituted
function similarCharacter(spine: string, all: Set<string>, substituted: Record<string, string>): string | null {
  if (all.has(spine)) return spine
  const base = spine.replace(/(nd|_mask|spr)$/, '')
  if (base === spine || !all.has(base)) return null
  substituted[spine] = base
  return base
}

// 官方文本里的标记：注音、颜色、换行、玩家名
export function cleanText(s: string): string {
  return s
    .replace(/\[ruby=[^\]]*\]([^[]*)\[\/ruby\]/g, '$1')
    .replace(/#n/g, '\n')
    .replace(/\[USERNAME\]/g, '老师')
    .replace(/\[[0-9A-Fa-f]{6}\]|\[-\]/g, '')
    .replace(/\[\/?(b|i|u|s|sup|sub)\]/g, '')
    .trim()
}

const CHAR_LINE = /^(\d);([^;]+);([^;]+)(?:;(.*))?$/
const SLOT_CMD = /^#(\d);([^;]+)(?:;(.*))?$/
const OPTION = /^\[n?s\d*\]/

const ACT: Record<string, string> = {
  greeting: 'greeting',
  jump: 'jump',
  shake: 'shake',
  hophop: 'hophop',
  stiff: 'stiff',
  closeup: 'closeup',
  falldownL: 'falldownL',
  falldownR: 'falldownR',
  black: 'black',
  sig: 'sig'
}
const ENTER: Record<string, string> = { a: 'fade', al: 'left', ar: 'right' }
const EXIT: Record<string, string> = { d: 'fade', dl: 'left', dr: 'right', hide: 'instant' }

type NewNode = StoryNode extends infer T ? (T extends StoryNode ? Omit<T, 'id'> : never) : never

export function importOfficial(
  g: OfficialGroup,
  assets: { characters: Set<string>; backgrounds: Set<string>; bgm: Set<string>; sfx: Set<string> }
): { episode: Episode; report: ImportReport } {
  const nodes: StoryNode[] = []
  const unsupported: Record<string, number> = {}
  const missing = { characters: new Set<string>(), backgrounds: new Set<string>(), bgm: new Set<string>(), sfx: new Set<string>() }
  let zhLines = 0
  let textLines = 0
  const note = (cmd: string): void => {
    unsupported[cmd] = (unsupported[cmd] ?? 0) + 1
  }

  const slots = new Map<number, string>()
  let committed = new Set<string>()
  // 台上变化、表情、气泡、动作攒着，挂到下一句台词上
  let enter: string[] = []
  let exit: string[] = []
  let highlight: string | null = null
  let faces: Record<string, string> = {}
  let act: Record<string, string[]> = {}
  let emotes: Record<string, string> = {}
  // #wait 是「下一步之前停一下」，挂到下一个节点；音效也挂到下一个节点开头
  let waitNext: Effect[] = []
  let soundNext: string | null = null
  let clearCenter = false
  let sizeNext: number | null = null
  const substituted: Record<string, string> = {}
  // 选项和分支：每个节点属于几号选项，每个选项节点的按钮号；选项可以嵌在分支里，号码全段不重复。第一次进分支时站位退回选项那一刻
  const laneOf = new Map<string, number>()
  const optionTags = new Map<string, number[]>()
  const parentLane = new Map<number, number>()
  const atChoice = new Map<number, { slots: [number, string][]; committed: Set<string>; enter: string[]; exit: string[] }>()
  let lane = 0

  const emit = (n: NewNode): StoryNode => {
    const node = { ...n, id: `o${nodes.length + 1}` } as StoryNode
    laneOf.set(node.id, lane)
    if (waitNext.length) {
      node.fx = [...waitNext, ...(node.fx ?? [])]
      waitNext = []
    }
    if (soundNext && !node.sound) {
      node.sound = soundNext
      soundNext = null
    }
    nodes.push(node)
    return node
  }
  const occupant = (slot: number): string | undefined => slots.get(slot)
  const place = (id: string, slot: number, style = 'fade'): void => {
    for (const [s, who] of slots) if (who === id) slots.delete(s)
    const occ = slots.get(slot)
    if (occ && occ !== id) {
      slots.delete(slot)
      enter = enter.filter((e) => !e.startsWith(`${occ}@`))
      if (committed.has(occ)) exit.push(occ)
    }
    slots.set(slot, id)
    enter = enter.filter((e) => !e.startsWith(`${id}@`))
    exit = exit.filter((e) => e.split(':')[0] !== id)
    enter.push(style === 'fade' ? `${id}@${slot}` : `${id}@${slot}:${style}`)
  }
  const remove = (slot: number, style = 'fade', who?: string): void => {
    const id = who ?? slots.get(slot)
    if (!id || ![...slots.values()].includes(id)) return
    for (const [s, x] of slots) if (x === id) slots.delete(s)
    enter = enter.filter((e) => !e.startsWith(`${id}@`))
    if (committed.has(id)) exit.push(style === 'fade' ? id : `${id}:${style}`)
  }
  const addAct = (id: string, a: string): void => {
    act[id] = [...(act[id] ?? []), a]
  }

  for (const row of g.rows) {
    const rowLane = row.selection ?? 0
    if (rowLane !== lane) {
      const snap = atChoice.get(rowLane)
      if (snap) {
        atChoice.delete(rowLane)
        slots.clear()
        for (const [s, who] of snap.slots) slots.set(s, who)
        committed = new Set(snap.committed)
        enter = [...snap.enter]
        exit = [...snap.exit]
        faces = {}
        act = {}
        emotes = {}
      }
      lane = rowLane
    }
    let choice: { tag: number; text: string }[] | null = null
    const rowFx: Effect[] = []
    const rowNotes: string[] = []
    let message: Omit<MessageNode, 'id' | 'type'> | null = null
    let speakerSlot: number | null = null
    // 这一行里「N;名字;表情」声明的角色：同一行的 #N 指令指的是他，即使他已经用 mN 换了位置
    const declared = new Map<number, string>()
    const raw = row.textZh || row.text
    if (row.text) {
      textLines++
      if (row.textZh) zhLines++
    }
    const texts = raw.split(';')
    const castName = (c: OfficialCast | undefined, fallback: string | null): string | null =>
      (row.textZh ? c?.nameZh : null) || c?.name || fallback
    const castNick = (c: OfficialCast | undefined): string | null => (row.textZh ? c?.nickZh : null) || c?.nick || null

    if (row.sound) {
      if (!assets.sfx.has(row.sound.toLowerCase())) missing.sfx.add(row.sound)
      soundNext = row.sound
    }

    for (const line of row.script) {
      const lower = line.toLowerCase()
      const ch = CHAR_LINE.exec(line)
      if (ch) {
        const slot = Number(ch[1])
        const c0 = row.cast[ch[2]] ?? { spine: null, name: ch[2], nick: null }
        const c = { ...c0, spine: c0.spine ? similarCharacter(c0.spine, assets.characters, substituted) : null }
        if (c0.spine && !c.spine) missing.characters.add(c0.spine)
        if (c.spine && occupant(slot) !== c.spine) place(c.spine, slot)
        if (c.spine) declared.set(slot, c.spine)
        if (ch[4] !== undefined && ch[4].trim()) {
          speakerSlot = slot
          message = {
            speaker: c.spine,
            name: castName(c, ch[2]),
            nick: castNick(c),
            text: cleanText(raw),
            expression: ch[3]
          }
        } else if (c.spine) {
          // 只有角色没台词：官方是在换这个角色的表情
          faces[c.spine] = ch[3]
        }
        continue
      }

      const sc = SLOT_CMD.exec(line)
      if (sc) {
        const slot = Number(sc[1])
        const cmd = sc[2]
        const who = declared.get(slot) ?? occupant(slot)
        if (cmd in ENTER) {
          if (who) place(who, slot, ENTER[cmd])
        } else if (cmd in EXIT) {
          remove(slot, EXIT[cmd], who)
        } else if (/^m[1-5]$/.test(cmd)) {
          if (who) place(who, Number(cmd[1]), 'fade')
        } else if (cmd === 'h') {
          if (who) highlight = who
        } else if (cmd === 'em') {
          const name = row.emo[(sc[3] ?? '').trim()]
          if (who && name) emotes[who] = `Emoticon_${name}`
          else note('em（对不上）')
        } else if (cmd in ACT) {
          if (who) addAct(who, ACT[cmd])
        } else {
          note(cmd)
          rowNotes.push(line)
        }
        continue
      }

      if (lower.startsWith('#title;') || lower.startsWith('#nextepisode;') || lower.startsWith('#ending;')) {
        const [a, b] = texts.length > 1 ? [texts[0], texts.slice(1).join(' ')] : [null, texts[0]]
        rowFx.push({ type: 'title', subtitle: a ? cleanText(a) : null, text: cleanText(b ?? '') })
      } else if (lower.startsWith('#place;')) {
        rowFx.push({ type: 'place', text: cleanText(raw) })
      } else if (lower.startsWith('#wait;')) {
        waitNext.push({ type: 'wait', duration: Number(line.split(';')[1]) / 1000 || 0 })
      } else if (lower === '#bgshake') {
        rowFx.push({ type: 'shake', target: 'bg' })
      } else if (lower === '#all;hide') {
        for (const s of [...slots.keys()]) remove(s, 'fade')
      } else if (lower.startsWith('#zmc;')) {
        // 镜头：#zmc;instant|move;x,y;大小[;毫秒]，大小 3160 是全景
        const m = /^#zmc;(\w+);(-?[\d.]+),(-?[\d.]+);([\d.]+)(?:;([\d.]+))?/i.exec(line)
        if (m) {
          const zoom = Math.max(1, Math.round((3160 / Number(m[4])) * 100) / 100)
          const sec = m[1].toLowerCase() === 'move' && m[5] ? Number(m[5]) / 1000 : 0
          rowFx.push({ type: 'camera', x: Number(m[2]), y: Number(m[3]), zoom: Math.min(4, zoom), ...(sec > 0.05 ? { duration: sec } : {}) })
        } else note('#zmc（格式不认识）')
      } else if (lower.startsWith('#fontsize;')) {
        const n = Number(line.split(';')[1])
        if (n > 0) sizeNext = Math.round((n / 64) * 100) / 100
      } else if (lower === '#hidemenu' || lower === '#showmenu' || lower === '#hidetextbox') {
      } else if (lower === '#clearst') {
        clearCenter = true
      } else if (lower.startsWith('#na;')) {
        const parts = line.split(';')
        const c = parts.length >= 3 ? row.cast[parts[1]] : undefined
        message = {
          speaker: null,
          name: parts.length >= 3 ? castName(c, parts[1]) : null,
          nick: castNick(c),
          text: cleanText(raw)
        }
      } else if (lower.startsWith('#st;') || lower.startsWith('#stm;')) {
        // 画面中央的文字：#st;[x,y];方式;字号;文字
        const m = /^#stm?;\[(-?\d+),(-?\d+)\]/i.exec(line)
        // 没有文字的 #st 只是清屏
        if (!cleanText(raw)) {
          clearCenter = true
          continue
        }
        message = {
          speaker: null,
          mode: 'center',
          at: m ? [Number(m[1]), Number(m[2])] : null,
          ...(clearCenter ? { clear: true } : {}),
          text: cleanText(raw)
        }
        clearCenter = false
      } else if (OPTION.test(line)) {
        if (!message && !choice) {
          choice = raw
            .split('\n')
            .map((t) => ({ tag: Number(/^\[n?s(\d*)\]/.exec(t.trim())?.[1] ?? 0), text: cleanText(t.replace(OPTION, '')) }))
            .filter((o) => o.text)
        }
      } else if (lower === '#continued') {
        rowFx.push({ type: 'title', subtitle: null, text: '待续' })
      } else {
        note(line.split(';')[0])
        rowNotes.push(line)
      }
    }

    const bgfx = row.bgEffect ? officialBgFx(row.bgEffect) : null
    if (row.bgEffect && !bgfx) {
      rowNotes.push(`背景特效 ${row.bgEffect}`)
      note(`背景特效 ${row.bgEffect}`)
    }

    let first: StoryNode | null = null
    const attach = (n: StoryNode): void => {
      if (bgfx) n.bgfx = bgfx
      if (first) return
      first = n
      if (rowFx.length) n.fx = [...(n.fx ?? []), ...rowFx]
      if (rowNotes.length && !message) n.official = rowNotes.join('\n')
    }

    if (row.bg) {
      let bg = sameName(row.bg.file, assets.backgrounds)
      if (!assets.backgrounds.has(bg)) {
        const sub = similarBackground(bg, assets.backgrounds)
        if (sub) {
          substituted[bg] = sub
          bg = sub
        } else missing.backgrounds.add(bg)
      }
      slots.clear()
      committed = new Set()
      enter = []
      exit = []
      highlight = null
      faces = {}
      act = {}
      emotes = {}
      const sec = row.transition ? Math.max(0.25, row.transition.inMs / 1000) : null
      attach(emit({ type: 'view', bg, transition: row.transition ? 'fade' : 'cut', ...(sec ? { transitionSec: sec } : {}) }))
    }
    if (row.bgm) {
      const bgm = row.bgm === 'Mute' ? null : sameName(row.bgm, assets.bgm)
      if (bgm && !assets.bgm.has(bgm)) missing.bgm.add(bgm)
      attach(emit({ type: 'music', bgm }))
    }
    if (message && !message.text.trim()) message = null
    if (choice?.length) {
      const c = emit({ type: 'choice', options: choice.map((o): ChoiceOption => ({ text: o.text })) } as NewNode)
      attach(c)
      optionTags.set(c.id, choice.map((o) => o.tag))
      for (const o of choice) {
        if (!o.tag) continue
        parentLane.set(o.tag, lane)
        atChoice.set(o.tag, { slots: [...slots], committed: new Set(committed), enter: [...enter], exit: [...exit] })
      }
    }
    if (message) {
      const here = new Set(slots.values())
      const keep = <T,>(o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k]) => here.has(k)))
      faces = keep(faces)
      act = keep(act)
      emotes = keep(emotes)
      if (highlight && !here.has(highlight)) highlight = null
      if (message.speaker && !here.has(message.speaker)) {
        // 说话人不在场（官方有时只换名字不放立绘）：当旁白显示名字
        message.speaker = null
      }
      if (sizeNext && sizeNext !== 1) message.size = sizeNext
      sizeNext = null
      if (!message.speaker) delete message.expression
      const m = emit({
        type: 'message',
        ...message,
        ...(enter.length ? { enter } : {}),
        ...(exit.length ? { exit } : {}),
        ...(highlight && highlight !== message.speaker ? { highlight } : {}),
        ...(Object.keys(faces).length ? { faces } : {}),
        ...(Object.keys(act).length ? { act: Object.fromEntries(Object.entries(act).map(([k, v]) => [k, v.length === 1 ? v[0] : v])) } : {}),
        ...(() => {
          const sp = message.speaker
          const rest = Object.fromEntries(Object.entries(emotes).filter(([k]) => k !== sp))
          return {
            ...(sp && emotes[sp] ? { emoticon: emotes[sp] } : {}),
            ...(Object.keys(rest).length ? { emotes: rest } : {})
          }
        })()
      } as NewNode)
      attach(m)
      committed = new Set(slots.values())
      if (rowNotes.length) m.official = rowNotes.join('\n')
      enter = []
      exit = []
      highlight = null
      faces = {}
      act = {}
      emotes = {}
      void speakerSlot
    } else if (!first && rowFx.length) {
      waitNext.push(...rowFx)
    }
  }

  // 把一串节点连起来：选项后面属于它的节点拆成各自的分支（分支里可以再有选项），走完都接到后面第一个不属于它的节点
  const link = (list: StoryNode[], exit: string | null): void => {
    for (let i = 0; i < list.length; i++) {
      const n = list[i]
      const tags = n.type === 'choice' ? (optionTags.get(n.id) ?? []) : []
      const owner = (x: StoryNode): number => {
        let tag = laneOf.get(x.id) ?? 0
        while (tag && !tags.includes(tag)) tag = parentLane.get(tag) ?? 0
        return tag
      }
      let j = i + 1
      const branches = new Map<number, StoryNode[]>()
      for (; j < list.length && tags.length; j++) {
        const tag = owner(list[j])
        if (!tag) break
        branches.set(tag, [...(branches.get(tag) ?? []), list[j]])
      }
      const follow = list[j]?.id ?? exit
      n.next = follow
      if (n.type === 'choice')
        n.options.forEach((o, k) => {
          const line = branches.get(tags[k]) ?? []
          if (line.length) o.next = line[0].id
          link(line, follow)
        })
      i = j - 1
    }
  }
  link(nodes, null)
  const title = g.titleZh ?? g.title ?? `官方剧情 ${g.group}`
  return {
    episode: { episode: g.group, title, start: nodes[0]?.id ?? null, nodes },
    report: {
      nodes: nodes.length,
      zhLines,
      textLines,
      unsupported,
      missing: {
        characters: [...missing.characters],
        backgrounds: [...missing.backgrounds],
        bgm: [...missing.bgm],
        sfx: [...missing.sfx]
      },
      substituted
    }
  }
}
