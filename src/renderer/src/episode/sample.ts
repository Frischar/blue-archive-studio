import type { Episode } from './types'

// 第一次打开、工作区里还没有这一集时的示例：两个角色、一个场景、五句台词

export const SAMPLE_SCRIPT = `场景：阿比多斯高中，对策委员会教室，傍晚。

白子推门进来。
白子：老师，今天的巡逻结束了。

星野趴在桌上，懒洋洋地抬起头。
星野：嗯～辛苦啦白子酱，大叔我刚睡醒呢。

白子：……前辈从中午睡到现在。
星野：被发现了啊。那作为补偿，明天的巡逻大叔陪你一起去吧。
白子：嗯。说好了。
`

export const SAMPLE_EPISODE: Episode = {
  episode: 1,
  title: '傍晚的教室',
  start: 'v1',
  nodes: [
    {
      id: 'v1',
      type: 'view',
      bg: 'BG_AbydosCouncilRoom3_Sunset',
      transition: 'fade',
      fx: [{ type: 'place', text: '阿比多斯高中 对策委员会教室' }],
      next: 'bgm1'
    },
    { id: 'bgm1', type: 'music', bgm: 'Theme_01', next: 'l1' },
    {
      id: 'l1',
      type: 'message',
      speaker: 'shiroko',
      text: '老师，今天的巡逻结束了。',
      expression: '01',
      enter: ['shiroko@2'],
      next: 'l2'
    },
    {
      id: 'l2',
      type: 'message',
      speaker: 'hoshino',
      text: '嗯～辛苦啦白子酱，大叔我刚睡醒呢。',
      expression: '00',
      enter: ['hoshino@4'],
      emoticon: 'Emoticon_Zzz',
      next: 'l3'
    },
    {
      id: 'l3',
      type: 'message',
      speaker: 'shiroko',
      text: '……前辈从中午睡到现在。',
      expression: '99',
      emoticon: 'Emoticon_Dot',
      next: 'l4'
    },
    {
      id: 'l4',
      type: 'message',
      speaker: 'hoshino',
      text: '被发现了啊。那作为补偿，明天的巡逻大叔陪你一起去吧。',
      expression: '07',
      emoticon: 'Emoticon_Sweat',
      next: 'l5'
    },
    {
      id: 'l5',
      type: 'message',
      speaker: 'shiroko',
      text: '嗯。说好了。',
      expression: '03',
      act: { shiroko: 'greeting' },
      next: null
    }
  ]
}
