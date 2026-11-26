import { getCharUses, getManifest } from '../assets/manifest'
import { NOTE_RE } from './types'

// 舞台上直接改台词的写法：
//   芹香：骗人！口水都流出来了！~~给她加一点惊讶的表情然后退场~~
// 「名字：」换说话人（中文名、名字或 ID 都行，写「旁白：」变旁白）；
// ~~ ~~ 之间是对 AI 许的愿：不进台词，存成这一句给 agent 的留言。BA 自己用（）表示内心独白、【】也会写进台词，所以都不用
const SPEAKER_RE = /^\s*([^：:\n]{1,16})[：:]\s*/

export interface ParsedLine {
  text: string
  note: string | null
  // undefined = 没写名字，不动说话人；null = 旁白
  speaker?: string | null
}

// 名字 → 角色 ID：全名、名字、ID 都认；同名的取官方剧情里出场最多的（通常是普通版，不是泳装、正月等）
export function findCharacter(name: string): string | undefined {
  const n = name.trim().toLowerCase()
  const chars = getManifest()?.characters ?? []
  const hits = chars.filter((c) => {
    const full = (c.name_cn ?? '').toLowerCase()
    const given = full.split(/\s+/).pop() ?? ''
    return c.id.toLowerCase() === n || full.replace(/\s+/g, '') === n.replace(/\s+/g, '') || given === n
  })
  return hits.sort((a, b) => getCharUses(b.id) - getCharUses(a.id) || a.id.length - b.id.length)[0]?.id
}

// 把台词和里面的想法分开
export function splitNotes(input: string): { text: string; note: string | null } {
  const notes: string[] = []
  const text = input.replace(NOTE_RE, (_m, a: string) => {
    if (a.trim()) notes.push(a.trim())
    return ''
  })
  return { text, note: notes.length ? notes.join('；') : null }
}

export function parseLine(input: string): ParsedLine {
  const { text, note } = splitNotes(input)
  let body = text
  let speaker: string | null | undefined
  const m = SPEAKER_RE.exec(body)
  if (m) {
    const name = m[1].trim()
    const id = name === '旁白' ? null : findCharacter(name)
    if (id !== undefined) {
      speaker = id
      body = body.slice(m[0].length)
    }
  }
  return { text: body.trim(), note, speaker }
}

export function lineForEdit(text: string, note: string | undefined): string {
  return note?.trim() ? `${text}~~${note.trim()}~~` : text
}
