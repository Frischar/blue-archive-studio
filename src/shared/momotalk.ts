// MomoTalk 对话：独立于剧集，存在工作区 _momotalk/<ID>.json
// 一段对话 = 和一个学生的聊天记录，按顺序一条条播放

// student：学生发的（左边深色气泡），speaker 不写就是这段对话的学生，群聊时写别的角色 ID
// sensei：老师发的（右边蓝气泡）
// reply：弹出「回复」卡片让老师选，选中的那句自动变成老师的蓝气泡；pick 是播放时选第几个
// favor：弹出来的粉色卡片（官方的羁绊剧情卡样式），标题和按钮上的字都能改
export type MomoKind = 'student' | 'sensei' | 'reply' | 'favor'

export interface MomoMessage {
  id: string
  kind: MomoKind
  speaker?: string | null
  text?: string
  // 贴纸文件名（emoticons/ 下的 ClanChat_Emoji_xx_Jp.png），写了就发贴纸，不发文字
  sticker?: string | null
  options?: string[]
  pick?: number
  // 从这条开始换 BGM（素材清单里的 ID），null = 停止，不写 = 不变
  bgm?: string | null
  // 卡片标题（缺省「羁绊剧情」）；按钮上的字用 text
  title?: string
}

export interface MomoChat {
  title: string
  student: string
  // 参与者：除了对话的学生，群聊里还会说话的人（输入框上方的头像）
  cast?: string[]
  messages: MomoMessage[]
}

export interface MomoChatItem {
  id: string
  title: string
  student: string
  count: number
  updatedAt: number
}

export const MOMO_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

export const newMessageId = (chat: MomoChat): string => {
  let n = chat.messages.length + 1
  while (chat.messages.some((m) => m.id === `m${n}`)) n++
  return `m${n}`
}

// 播放节奏（毫秒），照 README 里验收过的：点选项后停 680 再打字，按字数停 1350~2000，连发之间 520
export const MOMO_PACE = {
  afterPick: 680,
  between: 520,
  typingMin: 1350,
  typingMax: 2000,
  perChar: 45,
  beforeFavor: 680
}

export const typingMs = (text: string | undefined): number =>
  Math.min(MOMO_PACE.typingMax, Math.max(MOMO_PACE.typingMin, MOMO_PACE.typingMin + (text?.length ?? 0) * MOMO_PACE.perChar - 400))

// 这段对话的参与者：对话的学生、手动加的人、消息里出现过的人，按出现顺序去重
export function castOf(chat: MomoChat): string[] {
  const ids = [chat.student, ...(chat.cast ?? []), ...chat.messages.filter((m) => m.kind === 'student' && m.speaker).map((m) => m.speaker!)]
  return ids.filter((id, i) => id && ids.indexOf(id) === i)
}
