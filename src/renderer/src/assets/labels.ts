import { getBgLabel, getBgmLabel, getManifest } from './manifest'

// 界面显示用的中文名；演出文件和 MCP 用素材 ID

export const EMO_CN: Record<string, string> = {
  Angry: '生气', Chat: '说话', Dot: '省略号 …', Exclaim: '感叹 !', Exclamation: '感叹 !', Heart: '爱心', Music: '音符',
  Question: '疑问 ?', Shy: '害羞', Sigh: '叹气', Surprise: '吃惊 !?', Sweat: '流汗', Twinkle: '闪闪', Upset: '烦躁',
  Respond: '反应', Idea: '灵光一闪', Steam: '冒烟', Sad: '难过', Laugh: '笑', Tear: '流泪', Think: '思考', Zzz: '睡觉',
  Note: '音符', Aggro: '火大', QuestionMark: '问号', ExclamationMark: '感叹号', Anxiety: '不安', Action: '动作线', Bulb: '灯泡',
  Sweat_1: '流汗（一滴）', Sweat_2: '流汗（两滴）', Ice_S: '冰冻（小）', Ice_M: '冰冻（中）', Ice_V: '冰冻（竖）',
  Balloon_N: '气球', Balloon_T: '气球（尖）'
}

export const emoticonName = (id: string): string => {
  const key = id.replace(/^Emoticon_/, '')
  return EMO_CN[key] ?? key
}

export const bgName = (id: string): string => (id ? (getBgLabel(id)?.cn ?? id) : '未选背景')

export function bgmName(id: string | null): string {
  if (!id) return '停止 BGM'
  const b = getManifest()?.bgm.find((x) => x.id === id)
  const story = getBgmLabel(id)?.stories[0]
  return b?.description || (b?.title && b.title !== id ? b.title : story ? `${id}（${story}）` : id)
}
