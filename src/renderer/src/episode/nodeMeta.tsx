import { Clapperboard, Image, MessageSquare, Music, Split, type LucideIcon } from 'lucide-react'
import { castColor, castName } from './cast'
import { bgmName, bgName, emoticonName } from '../assets/labels'
import { parseEnter, parseExit } from './types'
import type { StoryNode, StoryNodeType } from './types'

// 各类节点的图标、名称、主色
export const NODE_META: Record<StoryNodeType, { label: string; icon: LucideIcon; color: string }> = {
  view: { label: '画面', icon: Image, color: '#5b8def' },
  message: { label: '台词', icon: MessageSquare, color: '#d97757' },
  video: { label: '视频', icon: Clapperboard, color: '#a072d9' },
  music: { label: '音乐', icon: Music, color: '#3fae7a' },
  choice: { label: '选项', icon: Split, color: '#d9a73b' }
}

export interface NodeSummary {
  title: string
  dot?: string
  body?: string
  tags: string[]
}

const FX_LABEL: Record<string, string> = { title: '标题', place: '地点', shake: '震屏', flash: '闪光', fade: '闪黑', tone: '色调', wait: '停顿' }
const fxTags = (node: StoryNode): string[] =>
  Array.isArray(node.fx) ? node.fx.map((fx) => `✦ ${FX_LABEL[fx?.type] ?? fx?.type}${fx?.type === 'tone' ? ` ${fx.mode}` : ''}`) : []

export function summarize(node: StoryNode): NodeSummary {
  const s = summarizeBase(node)
  const extra = [
    ...(node.sound ? [`♪ ${node.sound}`] : []),
    ...(node.type === 'message' && node.mode === 'center' ? ['中央文字'] : []),
    ...(node.type === 'message'
      ? Object.entries(node.act ?? {}).map(([who, a]) => `${castName(who)} ${Array.isArray(a) ? a.join('+') : a}`)
      : [])
  ]
  return { ...s, tags: [...fxTags(node), ...extra, ...s.tags] }
}

function summarizeBase(node: StoryNode): NodeSummary {
  switch (node.type) {
    case 'view':
      return { title: bgName(node.bg), tags: node.transition === 'fade' ? ['淡入'] : [] }
    case 'music':
      return {
        title: bgmName(node.bgm),
        tags: node.fade ? [`淡入 ${node.fade}s`] : []
      }
    case 'video':
      return { title: node.src, tags: node.skippable ? ['可跳过'] : [] }
    case 'choice':
      return { title: '老师的选项', body: node.options.map((o, i) => `${i + 1}. ${o.text}`).join('\n'), tags: [`${node.options.length} 个选项`] }
    case 'message':
      return {
        title: node.name ?? castName(node.speaker),
        dot: node.speaker ? castColor(node.speaker) : undefined,
        body: node.text,
        tags: [
          ...(node.expression ? [`表情 ${node.expression}`] : []),
          ...(node.emoticon ? [`气泡 ${emoticonName(node.emoticon)}`] : []),
          ...(node.enter ?? []).map((e) => {
            const m = parseEnter(e)
            return m ? `${castName(m.id)} 站 ${m.slot} 号位` : `登场 ${e}`
          }),
          ...(node.exit ?? []).map((e) => `${castName(parseExit(e).id)} 退场`)
        ]
      }
  }
}

export function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-md bg-[var(--cds-fill-secondary)] px-1.5 py-px font-mono text-[10.5px] text-[var(--cds-text-secondary)]">
      {children}
    </span>
  )
}
