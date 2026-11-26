import { CHAR_FADE, MOTIONS, TYPE_SPEED, nextNodeId, parseEnter, parseExit, playOrder, playRoute, type Episode, type MessageNode, type StoryNode } from './episode'
import { BG_FX, EFFECT_TYPES, TONE_MODES, blockingSeconds, type Effect } from './effects'

// 检查器：主进程（MCP 的 episode_validate）和界面共用，素材通过 AssetIndex 传入

export interface AssetIndex {
  characters: { id: string; name_cn?: string; animations: string[] }[]
  backgrounds: { id: string }[]
  emoticons: { id: string }[]
  bgm: { id: string }[]
  videos?: { id: string }[]
  sfx?: { id: string }[]
}

export type Severity = 'error' | 'warning'

export interface Issue {
  severity: Severity
  nodeId: string | null
  field?: string
  message: string
  fix?: string
}

export interface ValidateResult {
  ok: boolean
  errors: number
  warnings: number
  issues: Issue[]
  estimatedSeconds: number
}

const HOLD: Record<StoryNode['type'], number> = { message: 1.2, view: 0.8, music: 0.6, video: 2, choice: 1.5 }
const FADE_SEC = 0.5

function lev(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[b.length]
}

const FX_COLORS = ['black', 'white', 'red']
const FX_FIELDS: Record<string, string[]> = {
  title: ['text', 'subtitle', 'duration', 'delay'],
  place: ['text', 'duration', 'delay'],
  shake: ['target', 'strength', 'duration', 'delay'],
  flash: ['color', 'duration', 'delay'],
  fade: ['color', 'out', 'hold', 'in', 'delay'],
  tone: ['mode'],
  wait: ['duration', 'delay'],
  camera: ['x', 'y', 'zoom', 'duration']
}

function checkEffect(fx: Effect, i: number): [Severity, string, string?][] {
  const out: [Severity, string, string?][] = []
  const at = `fx[${i}]`
  const raw = fx as unknown as Record<string, unknown>
  if (!raw || typeof raw !== 'object') return [['error', `${at} 不是对象`]]
  if (!EFFECT_TYPES.includes(fx.type)) {
    return [['error', `${at} 的 type「${String(raw.type)}」不认识`, `可用：${EFFECT_TYPES.join('、')}`]]
  }
  for (const k of Object.keys(raw)) {
    if (k !== 'type' && !FX_FIELDS[fx.type].includes(k)) out.push(['warning', `${at}（${fx.type}）没有 ${k} 这个字段，会被忽略`, `可用字段：${FX_FIELDS[fx.type].join('、')}`])
  }
  if (fx.type === 'camera' && fx.zoom != null && (typeof fx.zoom !== 'number' || fx.zoom < 1 || fx.zoom > 4))
    out.push(['error', `${at}（camera）的 zoom 要在 1~4 之间`, '1 = 全景，1.25 稍近，1.7 特写'])
  for (const k of ['delay', 'duration', 'strength', 'out', 'hold', 'in']) {
    if (raw[k] === undefined || raw[k] === null) continue
    const v = raw[k]
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) out.push(['error', `${at} 的 ${k} 要写成不小于 0 的数字`])
    else if (k !== 'strength' && v > 30) out.push(['warning', `${at} 的 ${k} 是 ${v} 秒，有点长`])
  }
  if ((fx.type === 'title' || fx.type === 'place') && !(typeof fx.text === 'string' && fx.text.trim())) out.push(['error', `${at}（${fx.type}）缺少 text`])
  if (fx.type === 'wait' && typeof fx.duration !== 'number') out.push(['error', `${at}（wait）缺少 duration`])
  if ((fx.type === 'flash' || fx.type === 'fade') && fx.color != null && !FX_COLORS.includes(fx.color))
    out.push(['error', `${at} 的颜色「${fx.color}」不认识`, `可用：${FX_COLORS.join('、')}`])
  if (fx.type === 'shake' && fx.target != null && fx.target !== 'screen' && fx.target !== 'bg')
    out.push(['error', `${at} 的 target 只能是 screen 或 bg`])
  if (fx.type === 'tone' && !TONE_MODES.includes(fx.mode)) out.push(['error', `${at} 的色调「${String(fx.mode)}」不认识`, `可用：${TONE_MODES.join('、')}`])
  return out
}

function suggest(value: string, candidates: string[], n = 3): string | undefined {
  const v = value.toLowerCase()
  const ranked = candidates
    .map((c) => {
      const lc = c.toLowerCase()
      const score = lc.includes(v) || v.includes(lc) ? 0 : lev(v, lc) / Math.max(v.length, lc.length)
      return { c, score }
    })
    .sort((a, b) => a.score - b.score)
    .filter((x) => x.score < 0.6)
    .slice(0, n)
  return ranked.length ? `相近的有：${ranked.map((x) => x.c).join('、')}` : undefined
}

export function expressionExists(animations: string[], expr: string): boolean {
  if (animations.includes(expr)) return true
  const num = /^(\d+)/.exec(expr)?.[1]
  return !!num && animations.some((a) => a.startsWith(`${num}_`) || a === num)
}

const expressionsOf = (animations: string[]): string[] => animations.filter((a) => !/^(Idle_|Eye_)/i.test(a))

export function estimateSeconds(ordered: StoryNode[]): number {
  let t = 0
  for (const n of ordered) {
    if (n.type === 'message') t += (Array.from(n.text).length + CHAR_FADE) / TYPE_SPEED
    if (n.type === 'view' && n.transition === 'fade') t += FADE_SEC
    t += blockingSeconds(n.fx)
    t += HOLD[n.type]
  }
  return Math.round(t * 10) / 10
}

export function validateEpisode(episode: Episode, assets: AssetIndex | null): ValidateResult {
  const issues: Issue[] = []
  const add = (severity: Severity, nodeId: string | null, message: string, field?: string, fix?: string): void => {
    issues.push({ severity, nodeId, message, field, fix })
  }

  const ids = new Set(episode.nodes.map((n) => n.id))
  const chars = new Map((assets?.characters ?? []).map((c) => [c.id, c]))
  const bgs = new Set((assets?.backgrounds ?? []).map((b) => b.id))
  const emos = new Set((assets?.emoticons ?? []).map((e) => e.id))
  const bgms = new Set((assets?.bgm ?? []).map((b) => b.id))
  const videos = new Set((assets?.videos ?? []).map((v) => v.id))
  const sfx = new Set((assets?.sfx ?? []).map((x) => x.id.toLowerCase()))

  if (!assets) add('warning', null, '没有读到素材清单，跳过素材是否存在的检查')

  if (!episode.start) add('error', null, '缺少 start（第一个节点的 ID）', 'start', `可以填 ${episode.nodes[0]?.id ?? '第一个节点的 ID'}`)
  else if (!ids.has(episode.start)) add('error', null, `start 指向不存在的节点 ${episode.start}`, 'start', suggest(episode.start, [...ids]))

  for (const n of episode.nodes) {
    if (!/^[A-Za-z0-9_-]+$/.test(n.id)) add('error', n.id, `节点 ID「${n.id}」只能用字母、数字、下划线和短横线`, 'id')
    if (n.next && !ids.has(n.next)) add('error', n.id, `next 指向不存在的节点 ${n.next}`, 'next', suggest(n.next, [...ids]))
    if (n.type === 'choice')
      for (const [i, o] of (Array.isArray(n.options) ? n.options : []).entries())
        if (o.next && !ids.has(o.next)) add('error', n.id, `选项 ${i + 1} 指向不存在的节点 ${o.next}`, 'options', suggest(o.next, [...ids]))
  }

  const { ordered, detached, looped } = playOrder(episode)
  if (looped) add('error', ordered[ordered.length - 1]?.id ?? null, '连线绕回了前面的节点，播放会停在这里', 'next', '把这个节点的 next 改成后面的节点或 null')
  for (const n of detached) add('warning', n.id, '这个节点没有接进主线，不会被播放', 'next', '从主线上某个节点连线到它，或者删掉它')

  // 分支要回到汇合节点：沿分支走到底，没碰到 next 就提醒
  const byId = new Map(episode.nodes.map((n) => [n.id, n]))
  for (const n of episode.nodes) {
    if (n.type !== 'choice' || !Array.isArray(n.options) || !n.next) continue
    n.options.forEach((o, i) => {
      const seen = new Set<string>()
      let id = o.next ?? n.next ?? null
      let last: string = n.id
      while (id && id !== n.next && !seen.has(id)) {
        seen.add(id)
        last = id
        const cur = byId.get(id)
        id = cur ? nextNodeId(cur) : null
      }
      if (id !== n.next) add('warning', last, `选项 ${i + 1}「${o.text}」这条线没有接回汇合节点 ${n.next}`, 'next', `把这个节点的 next 改成 ${n.next}`)
    })
  }

  for (const n of episode.nodes) {
    if (n.bgfx && !(BG_FX as readonly string[]).includes(n.bgfx))
      add('error', n.id, `背景特效「${n.bgfx}」不认识`, 'bgfx', `可用：${BG_FX.join('、')}`)
    if (n.sound && assets?.sfx && !sfx.has(n.sound.toLowerCase()))
      add('warning', n.id, `音效 ${n.sound} 不在素材里，会没有声音`, 'sound', suggest(n.sound, (assets.sfx ?? []).map((x) => x.id)))
    if (n.fx !== undefined && n.fx !== null) {
      if (!Array.isArray(n.fx)) add('error', n.id, 'fx 要写成数组', 'fx', '例如 fx: [{ "type": "shake" }]')
      else {
        if (n.type === 'video' && n.fx.length) add('warning', n.id, '视频节点上的特效不会播放', 'fx', '挪到视频前后的节点上')
        n.fx.forEach((fx, i) => checkEffect(fx, i).forEach(([sev, msg, fix]) => add(sev, n.id, msg, 'fx', fix)))
      }
    }
    switch (n.type) {
      case 'view':
        if (!n.bg) add('error', n.id, '画面节点缺少 bg', 'bg')
        else if (assets && !bgs.has(n.bg)) add('error', n.id, `背景 ${n.bg} 不在素材里`, 'bg', suggest(n.bg, [...bgs]))
        if (n.transition != null && n.transition !== 'fade' && n.transition !== 'cut')
          add('error', n.id, `转场只能是 fade 或 cut，现在是 ${String(n.transition)}`, 'transition')
        break
      case 'music':
        if (n.bgm && assets && !bgms.has(n.bgm)) add('error', n.id, `BGM ${n.bgm} 不在素材里`, 'bgm', suggest(n.bgm, [...bgms]))
        break
      case 'video':
        if (!n.src) add('error', n.id, '视频节点缺少 src', 'src')
        else if (assets && !videos.has(n.src)) add('warning', n.id, `视频 ${n.src} 不在素材里，预览只显示占位`, 'src')
        break
      case 'choice':
        if (!Array.isArray(n.options) || !n.options.length) add('error', n.id, '选项节点至少要有一个选项', 'options', '例如 options: [{ "text": "选这个", "next": "分支第一个节点" }]')
        else n.options.forEach((o, i) => !o.text?.trim() && add('error', n.id, `选项 ${i + 1} 的文字是空的`, 'options'))
        break
      case 'message':
        if (!n.text?.trim()) add('error', n.id, '台词是空的', 'text')
        if (n.text?.includes('~~')) add('warning', n.id, '台词里有 ~~ ~~，这段不会显示，AI 也读不到', 'text', '从 text 里删掉，要留言就在软件里写')
        if (n.speaker && assets && !chars.has(n.speaker))
          add('error', n.id, `说话人 ${n.speaker} 不在素材里`, 'speaker', suggest(n.speaker, [...chars.keys()]))
        if (n.emoticon && assets && !emos.has(n.emoticon))
          add('error', n.id, `气泡 ${n.emoticon} 不在素材里`, 'emoticon', suggest(n.emoticon, [...emos]))
        for (const [who, e] of Object.entries(n.emotes ?? {}))
          if (assets && !emos.has(e)) add('error', n.id, `${who} 的气泡 ${e} 不在素材里`, 'emotes', suggest(e, [...emos]))
        for (const [who, a] of Object.entries(n.act ?? {}))
          for (const m of Array.isArray(a) ? a : [a])
            if (!(MOTIONS as readonly string[]).includes(m)) add('error', n.id, `${who} 的动作「${m}」不认识`, 'act', `可用：${MOTIONS.join('、')}`)
        for (const [who, face] of Object.entries(n.faces ?? {}))
          if (chars.has(who) && !expressionExists(chars.get(who)!.animations, face))
            add('error', n.id, `${who} 没有表情 ${face}`, 'faces', `可用：${expressionsOf(chars.get(who)!.animations).join('、')}`)
        if (n.mode != null && n.mode !== 'dialog' && n.mode !== 'center') add('error', n.id, `mode 只能是 dialog 或 center`, 'mode')
        if (n.mode === 'center' && n.speaker) add('warning', n.id, 'center 文字不显示说话人', 'speaker', '删掉 speaker，或改回对话框')
        if (n.expression && !n.speaker) add('warning', n.id, '旁白不需要表情', 'expression', '删掉 expression')
        if (n.expression && n.speaker && chars.has(n.speaker)) {
          const anims = chars.get(n.speaker)!.animations
          if (!expressionExists(anims, n.expression))
            add('error', n.id, `${n.speaker} 没有表情 ${n.expression}`, 'expression', `可用：${expressionsOf(anims).join('、')}`)
        }
        for (const e of n.enter ?? []) {
          const m = parseEnter(e)
          if (!m) add('error', n.id, `登场「${e}」格式不对`, 'enter', '写成 角色ID@站位，站位 1~5，可加 :left / :right / :instant，例如 shiroko@2 或 shiroko@2:left')
          else if (assets && !chars.has(m.id)) add('error', n.id, `登场角色 ${m.id} 不在素材里`, 'enter', suggest(m.id, [...chars.keys()]))
        }
        break
    }
  }

  // 上下场沿实际路线查：选项有几个就走几遍，每条分支都查到；同一个问题只报一次
  const reported = new Set<string>()
  const addOnce: typeof add = (severity, nodeId, message, field, fix) => {
    const key = `${nodeId}|${message}`
    if (reported.has(key)) return
    reported.add(key)
    add(severity, nodeId, message, field, fix)
  }
  const choices = ordered.filter((n) => n.type === 'choice')
  const routes = Math.max(1, ...choices.map((c) => c.options?.length ?? 1))
  for (let k = 0; k < routes; k++) {
    const picks = new Map(choices.map((c) => [c.id, k % Math.max(1, c.options?.length ?? 1)]))
    checkStage(playRoute(ordered, picks), addOnce)
  }

  const errors = issues.filter((i) => i.severity === 'error').length
  return {
    ok: errors === 0,
    errors,
    warnings: issues.length - errors,
    issues,
    estimatedSeconds: estimateSeconds(playRoute(ordered))
  }
}

type AddIssue = (severity: Severity, nodeId: string | null, message: string, field?: string, fix?: string) => void

function checkStage(route: StoryNode[], add: AddIssue): void {
  const slots = new Map<number, string>()
  const slotOf = (id: string): number | undefined => [...slots].find(([, who]) => who === id)?.[0]
  for (const n of route) {
    if (n.type === 'view') {
      slots.clear()
      continue
    }
    if (n.type !== 'message') continue
    const msg = n as MessageNode

    for (const e of msg.exit ?? []) {
      const id = parseExit(e).id
      const s = slotOf(id)
      if (s === undefined) add('error', n.id, `${id} 不在场，不能退场`, 'exit', '删掉这条退场，或先让它登场')
      else slots.delete(s)
    }
    const moves = (msg.enter ?? []).map(parseEnter).filter((m) => m !== null)
    for (const { id, slot } of moves) {
      const old = slotOf(id)
      if (old === undefined) continue
      if (old === slot) add('warning', n.id, `${id} 已经在 ${slot} 号位，这条登场多余`, 'enter', '删掉这条登场')
      else add('warning', n.id, `${id} 已在 ${old} 号位，这里会移到 ${slot} 号位`, 'enter', '只想换位就保持这样；不想换就删掉这条登场')
      slots.delete(old)
    }
    // 站到有人的位置上：原来的人被挤下去（和官方一样），只提醒；同一句里两个人抢同一个位置才算错
    const placed = new Set<string>()
    for (const { id, slot } of moves) {
      const occupant = slots.get(slot)
      if (occupant && occupant !== id) {
        if (placed.has(occupant)) add('warning', n.id, `这一句里 ${occupant} 和 ${id} 都写了 ${slot} 号位，${id} 会站上去`, 'enter', `删掉 ${occupant}@${slot}，或给他换个位置`)
        else add('warning', n.id, `${slot} 号位的 ${occupant} 会被挤下去，换成 ${id}`, 'enter', `不想让 ${occupant} 下场，就给 ${id} 换个空位`)
      }
      slots.set(slot, id)
      placed.add(id)
    }

    if (msg.speaker && slotOf(msg.speaker) === undefined) {
      const free = [3, 2, 4, 1, 5].find((s) => !slots.has(s))
      add(
        'error',
        n.id,
        `说话人 ${msg.speaker} 不在场`,
        'speaker',
        free ? `在这句或之前加登场，例如 enter: ["${msg.speaker}@${free}"]` : '台上已满 5 人，先让一人退场再让说话人登场'
      )
    }
    for (const who of [...Object.keys(msg.act ?? {}), ...Object.keys(msg.faces ?? {}), ...Object.keys(msg.emotes ?? {})])
      if (slotOf(who) === undefined) add('error', n.id, `${who} 不在场，不能做动作、换表情或冒气泡`, 'act', '先让它登场')
    if (msg.highlight && slotOf(msg.highlight) === undefined)
      add('error', n.id, `高亮的 ${msg.highlight} 不在场`, 'highlight', '改成在场角色，或留空（高亮说话人）')
  }
}
