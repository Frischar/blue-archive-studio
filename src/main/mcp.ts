import { app, BrowserWindow, ipcMain } from 'electron'
import { createServer } from 'http'
import { randomUUID } from 'crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { playOrder, sortByPlayOrder, type Episode, type StoryNode } from '../shared/episode'
import { validateEpisode, type ValidateResult } from '../shared/validate'
import { assetIndex, loadMainManifest } from './paths'
import { readdirSync, existsSync } from 'fs'
import { join } from 'path'
import { WORKSPACE_DIR, currentEpisode, nextEpisodeNumber, readPartText, writeFromAgent } from './workspace'
import { nextId, readReview, writeReview } from './review'
import { applyChanges, diffEpisodes, replaceChanges, type Proposal } from '../shared/review'
import { getRenderJob, latestRenderJob, startRender } from './render'
import { assetLabels, expressionGuide, normalize } from './guides'
import { convertOfficial, searchOfficial } from './official'

// MCP 服务：只监听本机，外部 agent 查素材、读剧本、编排节点；写入走工作区文件，界面实时刷新并高亮改动

export const MCP_PORT = Number(process.env.BA_MCP_PORT ?? 7801)
const NODE_TYPES = ['view', 'message', 'video', 'music', 'choice'] as const

let selection: { episode: string; nodeId: string | null } = { episode: currentEpisode(), nodeId: null }
const previewWaiters = new Map<string, (r: { ok: boolean; dataUrl?: string; error?: string }) => void>()

ipcMain.on('mcp:selection', (_e, episode: string, nodeId: string | null) => {
  selection = { episode, nodeId }
})
ipcMain.on('mcp:preview-result', (_e, reqId: string, result: { ok: boolean; dataUrl?: string; error?: string }) => {
  previewWaiters.get(reqId)?.(result)
  previewWaiters.delete(reqId)
})

function requestPreview(episode: string, nodeId: string): Promise<{ ok: boolean; dataUrl?: string; error?: string }> {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return Promise.resolve({ ok: false, error: '软件窗口没有打开' })
  const reqId = randomUUID()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      previewWaiters.delete(reqId)
      resolve({ ok: false, error: '截图超时（15 秒）' })
    }, 15000)
    previewWaiters.set(reqId, (r) => {
      clearTimeout(timer)
      resolve(r)
    })
    win.webContents.send('mcp:preview-request', reqId, episode, nodeId)
  })
}

const serialize = (ep: Episode): string => JSON.stringify(ep, null, 2) + '\n'

function readEpisode(id: string): Episode {
  const text = readPartText(id, 'episode')
  if (text === null) throw new Error(`${id} 还没有演出文件，先用 episode_create 建一集`)
  try {
    return JSON.parse(text) as Episode
  } catch (e) {
    throw new Error(`${id}/episode.json 不是合法 JSON：${(e as Error).message}`)
  }
}

function checkNodeShape(n: Record<string, unknown>): string | null {
  if (typeof n.id !== 'string' || !n.id) return '节点缺少 id'
  if (!NODE_TYPES.includes(n.type as (typeof NODE_TYPES)[number])) return `${n.id} 的 type 必须是 ${NODE_TYPES.join(' / ')}`
  return null
}

function writeEpisode(id: string, ep: Episode): ValidateResult {
  writeFromAgent(id, 'episode', serialize(ep))
  return validateEpisode(ep, assetIndex())
}

// 写入后的回执只列前 30 条，episode_validate 列全部
function summary(v: ValidateResult, limit = 30): string {
  const head = v.ok ? `检查通过（${v.warnings} 个提醒）` : `检查发现 ${v.errors} 个错误、${v.warnings} 个提醒`
  const more = v.issues.length > limit ? [`……还有 ${v.issues.length - limit} 条，用 episode_validate 看全部`] : []
  const lines = v.issues
    .slice(0, limit)
    .map((i) => `- [${i.severity === 'error' ? '错误' : '提醒'}] ${i.nodeId ?? '整集'}${i.field ? `.${i.field}` : ''}：${i.message}${i.fix ? `（${i.fix}）` : ''}`)
  return [head, `预计时长 ${v.estimatedSeconds} 秒`, ...lines, ...more].join('\n')
}

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] })

// AI 的三段说明，人在审批页看到的就是这些
const reasonArgs = {
  observation: z.string().optional().describe('「我认为这一块：……」现在这段有什么问题或可以怎么更好，新请求必填'),
  improvement: z.string().optional().describe('「所以修改……会更加……」这样改之后会变好在哪，新请求必填。这句会直接显示给用户，用大白话写，不要写节点 ID'),
  original: z.string().optional().describe('「原来的……比较……」原来的写法差在哪，新请求必填；全新内容就写原来没有这一段'),
  proposal: z.string().optional().describe('追加到自己还没审批的修改请求（ID），比如接着改那个请求里新增的节点；不填就新开一条'),
  task: z.string().optional().describe('这次改动是为了哪条任务（tasks_get 里的 ID），人审批通过后任务自动关闭')
}
type ReasonArgs = { observation?: string; improvement?: string; original?: string; proposal?: string; task?: string }

// 所有改剧本的工具都走这里：在副本上改，比出差异生成修改请求，不碰 episode.json
function propose(episode: string, args: ReasonArgs, mutate: (ep: Episode) => void): string {
  const ep = readEpisode(episode)
  const review = readReview(episode)
  const open = args.proposal ? review.proposals.find((p) => p.id === args.proposal) : undefined
  if (args.proposal && !open) throw new Error(`修改请求 ${args.proposal} 不存在`)
  if (open && open.status !== 'open') throw new Error(`修改请求 ${open.id} 已经审批完了，用 proposals_get 看结果，要继续改就新开一条`)
  if (!open && !(args.observation?.trim() && args.improvement?.trim() && args.original?.trim()))
    throw new Error('新的修改请求必须写 observation、improvement、original 三段说明')
  if (args.task && !review.tasks.some((t) => t.id === args.task)) throw new Error(`任务 ${args.task} 不存在，用 tasks_get 查`)
  const draft = open ? applyChanges(ep, open.changes, () => true) : (structuredClone(ep) as Episode)
  mutate(draft)
  const sorted = sortByPlayOrder(draft)
  const changes = diffEpisodes(ep, sorted)
  if (!changes.length) throw new Error('这次没有实际改动')
  let p: Proposal
  if (open) {
    p = open
    replaceChanges(p, changes)
    p.reason = {
      observation: args.observation?.trim() || p.reason.observation,
      improvement: args.improvement?.trim() || p.reason.improvement,
      original: args.original?.trim() || p.reason.original
    }
    if (args.task) p.task = args.task
  } else {
    p = {
      id: nextId(review, 'pr'),
      createdAt: Date.now(),
      reason: { observation: args.observation!.trim(), improvement: args.improvement!.trim(), original: args.original!.trim() },
      ...(args.task ? { task: args.task } : {}),
      status: 'open',
      changes
    }
    review.proposals.push(p)
  }
  writeReview(episode, review)
  const v = validateEpisode(sorted, assetIndex())
  return `已提交修改请求 ${p.id}（${changes.length} 处改动），还没写进剧本，等用户在软件的「审批」里决定，之后用 proposals_get 看结果。\n全部接受后的检查结果：\n${summary(v)}`
}
const json = (v: unknown) => text(JSON.stringify(v, null, 2))
const fail = (e: unknown) => ({ content: [{ type: 'text' as const, text: `失败：${(e as Error).message}` }], isError: true })

const EMOTICON_CN: Record<string, string> = {
  Emoticon_Dot: '……沉默、无语', Emoticon_Chat: '说话中', Emoticon_Think: '思考', Emoticon_Question: '？疑惑',
  Emoticon_Exclaim: '！注意到、吃惊', Emoticon_Surprise: '?! 大吃一惊', Emoticon_Sweat: '流汗、尴尬、慌张', Emoticon_Sigh: '叹气、无奈',
  Emoticon_Heart: '心动、喜欢', Emoticon_Music: '哼歌、开心', Emoticon_Twinkle: '闪闪发光、得意', Emoticon_Shy: '害羞',
  Emoticon_Angry: '生气', Emoticon_Upset: '烦躁、不满', Emoticon_Respond: '回应、点头', Emoticon_Bulb: '灵光一闪',
  Emoticon_Sad: '沮丧、难过', Emoticon_Steam: '气呼呼', Emoticon_Tear: '落泪', Emoticon_Zzz: '睡着、困'
}

const episodeArg = z.string().regex(/^[A-Za-z0-9_-]+$/).default(() => currentEpisode()).describe('集 ID，即 workspace 下的文件夹名，默认软件当前打开的那一集')

const FORMAT_HELP = `演出文件格式：{ episode, title, start, nodes: [...] }。节点之间用 next 连成一条线，播放顺序 = 从 start 沿 next 走。
节点类型：
- view：{ id, type:"view", bg:"背景ID", transition:"fade"|"cut", transitionSec?:淡入秒数, next }，换画面时清场
- music：{ id, type:"music", bgm:"BGM ID" 或 null(停止), fade?:淡入秒数, next }
- message：{ id, type:"message", speaker:"角色ID" 或 null(旁白), name?, nick?, text, expression?, emoticon?, enter?, exit?, act?, faces?, emotes?, highlight?, mode?, at?, clear?, next }
- video：{ id, type:"video", src:"视频ID", next }
- choice：{ id, type:"choice", options:[{ text:"选项文字", next:"这个选项第一个节点ID" }, ...], next:"汇合节点ID" }，弹出官方样式的选项按钮让老师选。每个选项走自己的几句台词，分支最后一个节点的 next 必须写汇合节点；option 的 next 不写就直接到汇合节点。分支里不要换场，选项写老师说的话，2~3 个为宜；导出视频时走第一个选项
所有节点都可以加 sound:"音效ID"（节点开始时放一次，如 SE_Door_01、SE_Footstep_01）、bgfx（背景特效，见下）和 fx:[...]（见下）。
背景特效 bgfx：这个节点期间持续的氛围，连续几个节点写同一个就一直持续，不写就停。官方用得很多：
  dust 空气里的光尘（最常用，室内、黄昏）/ bigdust 扬起的尘土 / ash 灰烬 / embers 火星 / fire 火光 /
  flashback 回忆滤镜（褪色泛白，回忆段每句都写）/ red 红色危机滤镜 / gray 黑白 / sepia 老照片 /
  focusline 集中线（震惊、冲击的那一句）/ rain 雨 / snow 雪 / snowstorm 暴风雪 / mist 雾 / sandstorm 沙尘暴 /
  shining 闪闪发光 / sakura 樱花 / grain 胶片噪点 / tvnoise 电视雪花

台词（message）的写法，和官方剧情一一对应：
- speaker 必须在场（本句或之前 enter 过）；每个站位同时只能一人，站到有人的位置上会把原来的人挤下场（和官方一样）。旁白 speaker 写 null。
- 站位与调度硬性契约（严格遵循官方 42 万行指令数据反演规范）：
  · 【同台人数红线】：官方 0~2 人占 95.5%（单人 61%、双人 21%、无立绘 14%），3 人为多人戏上限（4.2%）。绝对禁止 4 人及以上立绘同台！
  · 【单人戏】：一律站 3 号位（正中）。重要独白/宣言可加 act:"closeup"。
  · 【双人戏（黄金 1/5 双翼法则）】：标准站位为 A 站 1、B 站 5（官方占 65%），为大立绘、光环、黑翼与重火器留出宽阔呼吸感与视线对峙；仅私密耳语用 2 与 4（占 35%）。
  · 【三人戏（黄金等边三叉戟）】：严格站 1、3、5 号位（官方占 84%），严禁使用拥挤的 2/3/4。
  · 【多人群像接力（4 人以上）】：严禁全员上台！采用双翼轮替制：场上常驻 1 与 5 两人，其余人幕后插话（speaker:null, name:"角色名", nick:"社团"）；需要登台时由当前角色 exit 后候场角色 enter 接力。
  · 【站定即锚定原则（严禁机械平移）】：角色就位后，交替说话时【双方坚决留在原地不动】（官方原位留存率 >96.7%）。依靠 highlight 亮暗聚焦、表情高频切换、气泡与动作抓取视线，严禁在说话人切换时机械平移到 3！
  · 【平移换位合法情境】：仅限三种：① 迎新让位（单人 3 移到 1，为 5 号位新登场腾位）；② 退场居中（一人 exit 后，剩余单人平移回 3 居中）；③ 强烈戏剧逼近/逃跑（5 逼到 4、3，另一方被逼出屏幕）。
  · 配角插话与不重要台词不上立绘：路人、广播、电话那头，写 speaker:null 加 name，不 enter。
  · 旁白和无立绘角色（如 Sensei）说话时，在场学生的站位保持不变。
  · 【暗场名片必须完整】：黑灯、纯背景或无立绘发言（speaker:null）时，必须显式补全 name:"姓名" 与 nick:"所属部活"（如 nick:"补课部"），否则暗场下所属标签无法渲染。
- name / nick：对话框里的名字和名字后的小字，缺省用角色名和学校；旁白要显示名字时写 name（如「？？？」）。
- expression：说话人的表情编号（如 "03"、"05"），用 character_get 查该角色每个编号的情绪；非说话人的表情写 faces:{ "角色ID":"编号" }。
  · 【表情契约】：发话者几乎每句都必须切换表情（官方换频 84.4%），严禁连续多句同一表情。
  · 对方说出荒谬暴论或关键转折时，为倾听者配置 faces:{ "听者": "04" } 进行同步流汗/震惊切镜反应。
- enter：["角色ID@站位"]，站位 1~5（3 是正中）；加 ":left" / ":right" 从画面外滑入，":instant" 直接出现，缺省淡入。已在场的角色写新站位就是平移换位。
- exit：["角色ID"]，可加 ":left" / ":right" 滑出、":instant" 直接消失，缺省淡出。
- act：{ "角色ID": 动作 或 [动作...] }，同一角色多个动作依次播放。动作：
  greeting 鞠躬打招呼 / jump 跳一下 / hophop 开心地连跳两下 / shake 左右摇（惊慌、拒绝）/ shake2 小幅摇 /
  stiff 吓一跳往上一抖 / closeup 凑近（放大并保持，到退场、换场或 normal 恢复）/ falldownL、falldownR 向左 / 向右倒下 / flip 翻转 /
  black 变成黑剪影、sig 变成神秘剪影（保持到 act 写 normal 或换场）
  【动作契约】：falldownL/R（昏厥倒地）绝对禁止带台词，必须独立占一行空文本；stiff 建议配合 SE_BoomEffect_01 或 SE_Tampe_02；hophop 建议配合 SE_Cartoon_01。
- emoticon：说话人头上的气泡（官方动画 + 音效），其他角色用 emotes:{ "角色ID":"气泡ID" }。官方气泡：
  Emoticon_Dot（……沉默）、Emoticon_Chat（说话中）、Emoticon_Think（思考）、Emoticon_Question（？）、Emoticon_Exclaim（！）、
  Emoticon_Surprise（?!）、Emoticon_Sweat（流汗）、Emoticon_Sigh（叹气）、Emoticon_Heart（心动）、Emoticon_Music（哼歌、开心）、
  Emoticon_Twinkle（闪闪发光）、Emoticon_Shy（害羞）、Emoticon_Angry（生气）、Emoticon_Upset（烦躁）、Emoticon_Respond（回应）、
  Emoticon_Bulb（灵光一闪）、Emoticon_Sad（沮丧）、Emoticon_Steam（气呼呼）、Emoticon_Tear（落泪）、Emoticon_Zzz（睡着）
- highlight：不写时说话人亮、其他人变暗；旁白时可指定一个角色亮着。
- size：这一句的字号倍率，1 正常，喊叫 1.3~1.6，小声 0.8。
- mode:"center"：不出对话框，文字在画面中央浮现（读信、独白、回忆），连续的 center 句会叠在一起；at:[x,y] 指定位置（画面中心为 0，y 向上，约 ±960 × ±540），clear:true 先清掉之前叠着的。注意：center 模式下 speaker 必须为 null。
- 官方黄金律动节奏（4 拍循环公式）：
  · 每 1 句台词：说话人必换表情（84% 官方标准）；
  · 每 3~4 句台词：配置一个气泡（emoticon）或动作（act）；
  · 每 4 句台词：配合一次音效（sound）；
  · 重大转折/暴论/断电前：插入留白拍（text:"……", fx:[{type:"wait",duration:1.0}]），配合 BGM 骤停 { type: "music", bgm: null }。
- 标准分镜模板（直接套用）：
  · 双人戏：enter:["A@1","B@5"] -> A说话(exp:"02",emo:"Emoticon_Sweat") -> B说话(exp:"01",原位不动) -> A说话(exp:"05",act:{A:"shake"})
  · 迎新让位：A@3说话 -> 新人B登场 enter:["A@1","B@5:right"]（A由3让至1，B自右滑入5）
  · 多人接力：A@1与B@5在场 -> C幕后插话(speaker:null,name:"C",nick:"社团") -> A退场 exit:["A"] -> C进场 enter:["C@1:left"]
  · 搞笑爆发：台词 -> 留白拍(text:"……",fx:[{type:"wait",duration:1.0}]) -> 静音 {type:"music",bgm:null} -> 爆发句(size:1.4,bgfx:"focusline",act:{B:"stiff"},sound:"SE_BoomEffect_01")
素材名一律用 assets_list 查到的 ID。

特效 fx：view / music / message 节点都可以加 fx:[...]，节点开始时一起触发，每条可带 delay(秒) 错开：
- {type:"title", text, subtitle?, duration?}：章节标题卡（黑底大字），放完才开始这一句。常放在一集开头，subtitle 写「第 1 话」
- {type:"place", text, duration?}：左上角地点条，不挡台词。常放在换场后的第一个节点
- {type:"shake", target?:"screen"|"bg", strength?:像素, duration?}：震屏，撞击、惊吓、爆炸；官方剧情的 #bgshake 对应 target:"bg"
- {type:"flash", color?:"white"|"red"|"black", duration?}：闪光，冲击或回忆切入
- {type:"fade", color?:"black"|"white", out?, hold?, in?}：闪黑 / 闪白，盖住再揭开，挡台词
- {type:"tone", mode:"normal"|"gray"|"sepia"|"night"}：画面色调，一直保持到下一次 tone；回忆用 gray 或 sepia，结束时切回 normal
- {type:"wait", duration}：停顿，挡台词；官方常在换场、沉默前后停 0.5~2 秒
- {type:"camera", x?, y?, zoom?, duration?}：镜头推近 / 平移，一直保持到下一次 camera，换场时自动回到全景。zoom 1 = 全景，1.25 稍近，1.67 特写；
  x / y 是对准的点（中心为 0，y 向上，单位和官方 #zmc 相同，±600 左右就到边）；duration 秒数，不写就直接切。拉回全景写 {type:"camera"}
特效要克制：大部分台词不加，只在情绪或场景转折处用。
想看官方怎么写：official_search 找一段官方剧情，official_import 导进来，再 episode_get 读它的节点。`

function buildServer(): McpServer {
  const server = new McpServer(
    { name: 'blue-archive-studio', version: app.getVersion() },
    {
      instructions:
        '这是 Blue Archive Studio 的编排接口。剧情由人写好，你负责把白话剧本编排成 BA 风格的演出：先 script_get 读剧本、assets_list 查素材，再用 nodes_upsert 一次提交一整场戏，看回执里的检查结果，用 node_update 修，必要时 episode_preview 截图自查。\n\n' +
        '【修改要审批，不会直接写进剧本】nodes_upsert / node_update / nodes_delete 只是提交修改请求，用户在软件的「审批」里逐处接受或拒绝，接受的才写进去。新请求必须写三段说明：observation（我认为这一块……）、improvement（所以修改……会更加……）、original（原来的……比较……）。episode_get 读到的是已写入的内容，不含待审批的；接着改自己待审批的内容时填 proposal 参数。之后用 proposals_get 看结果，被拒绝的改动照 note 里的话重新想。\n' +
        '【任务】用户可能派活：tasks_get 读待办任务和节点范围，做完提交修改请求时 task 参数填任务 ID，审批通过后任务自动关闭。用户说「看看任务」「有什么活」时就是指这个。\n\n' +
        '【素材怎么查，别搞混】所有能用的名字都从下面这些工具拿，不要去翻素材文件夹、不要猜文件名：\n' +
        '- 角色 ID：assets_list kind=characters，query 写中文名（芹香、星野）\n' +
        '- 表情 expression / faces：每个角色自己的编号（00、05…），不是文件。用 character_get 查这个角色的表情，每个编号都附了情绪和官方台词例句，照台词情绪挑\n' +
        '- 动作 act：固定的十几个词（jump、hophop、shake…），所有角色通用，不用查，见下方列表\n' +
        '- 气泡 emoticon / emotes：固定的 Emoticon_* ID，见下方列表\n' +
        '- 背景 bg、BGM、音效 sound：assets_list 分别用 backgrounds、bgm、sfx 查，背景和 BGM 可以用中文搜（教室 黄昏、对策委员会）\n\n' +
        '用户会在台词里用 ~~ ~~ 给你写想法（比如「~~给他加一点惊讶的表情然后退场~~」），这些不进台词，用 comments_get 读出来，照着改那个节点，改完用 comment_resolve 清掉；用户说「看看我的想法」「处理一下留言」时就是指这个。说「改这句」时用 selection_get 看选中的是哪句。\n\n' +
        FORMAT_HELP
    }
  )

  server.registerTool(
    'assets_list',
    {
      description:
        '查素材，按官方剧情里用得多少排序（常用的在前）。query 可以写中文（教室、黄昏、阿比多斯、芹香）、剧情标题或 ID，空格分开多个词都要命中。\n' +
        '- characters：角色 ID、中文名、学校、官方出场次数。表情是每个角色自己的编号，要挑表情用 character_get 看说明\n' +
        '- backgrounds：背景 ID、中文名、是否动态、常用于哪些剧情\n' +
        '- bgm：BGM ID、名字、常用于哪些剧情（可借此判断氛围）\n' +
        '- emoticons：官方动画气泡 ID 和中文意思\n' +
        '- sfx：音效（两千多个，ID 是英文，如 SE_Door_01、SE_Footstep_01、SE_Explosion_01，用英文关键词筛）',
      inputSchema: {
        kind: z.enum(['characters', 'backgrounds', 'emoticons', 'bgm', 'sfx']),
        query: z.string().optional().describe('关键词，中文或 ID；空格分开的几个词都要命中'),
        limit: z.number().int().min(1).max(300).default(30)
      }
    },
    async ({ kind, query, limit }) => {
      const m = loadMainManifest()
      if (!m) return fail(new Error('没有读到素材清单 manifest.json'))
      const words = normalize(query?.trim() ?? '').split(/\s+/).filter(Boolean)
      const hit = (...fields: (string | undefined | null)[]): boolean => {
        const hay = normalize(fields.filter(Boolean).join(' '))
        return words.every((w) => hay.includes(w))
      }
      const L = assetLabels()
      const page = <T,>(items: T[]) => json({ total: items.length, items: items.slice(0, limit) })
      switch (kind) {
        case 'characters':
          return page(
            m.characters
              .filter((c) => hit(c.id, c.name_cn, c.name_jp, c.school))
              .map((c) => ({ id: c.id, name: c.name_cn, school: c.school ?? null, uses: L.characters?.[c.id]?.uses ?? 0 }))
              .sort((a, b) => b.uses - a.uses)
          )
        case 'backgrounds':
          return page(
            m.backgrounds
              .map((b) => ({ b, l: L.backgrounds[b.id] }))
              .filter(({ b, l }) => hit(b.id, l?.cn, b.description, ...(l?.stories ?? [])))
              .sort((x, y) => (y.l?.uses ?? 0) - (x.l?.uses ?? 0))
              .map(({ b, l }) => ({ id: b.id, name: l?.cn ?? b.description ?? b.id, dynamic: !!b.spine || undefined, uses: l?.uses ?? 0, used_in: l?.stories ?? [] }))
          )
        case 'bgm':
          return page(
            m.bgm
              .map((b) => ({ b, l: L.bgm[b.id] }))
              .filter(({ b, l }) => hit(b.id, b.title, b.description, ...(l?.stories ?? [])))
              .sort((x, y) => (y.l?.uses ?? 0) - (x.l?.uses ?? 0))
              .map(({ b, l }) => ({ id: b.id, name: b.description || (b.title && b.title !== b.id ? b.title : null), uses: l?.uses ?? 0, used_in: l?.stories ?? [] }))
          )
        case 'emoticons':
          return page(
            Object.entries(EMOTICON_CN)
              .filter(([id, cn]) => hit(id, cn))
              .map(([id, cn]) => ({ id, meaning: cn }))
          )
        case 'sfx':
          return page((m.sfx ?? []).filter((x) => hit(x.id)).map((x) => ({ id: x.id })))
      }
    }
  )

  server.registerTool(
    'character_get',
    {
      description:
        '看一个角色能用的表情：表情是编号（00、05…），每个都附上官方剧情里它常配的气泡推出的情绪、用过的次数和台词例句，照台词的情绪挑。' +
        '写在说话人的 expression，或别人的 faces:{角色ID:编号}。找不到 ID 时先用 assets_list 按中文名查。',
      inputSchema: { id: z.string().describe('角色 ID，如 serika、hoshino') }
    },
    async ({ id }) => {
      const m = loadMainManifest()
      const c = m?.characters.find((x) => x.id === id)
      if (!c) return fail(new Error(`没有角色 ${id}，用 assets_list kind=characters 按中文名查 ID`))
      const guide = expressionGuide()[id] ?? {}
      const codes = c.animations.filter((a) => !/^(Idle_|Eye_)/i.test(a))
      const used = codes
        .filter((x) => guide[x])
        .sort((a, b) => guide[b].uses - guide[a].uses)
        .map((x) => ({ expression: x, mood: guide[x].mood ?? '平常', uses: guide[x].uses, examples: guide[x].samples }))
      return json({
        id,
        name: c.name_cn,
        school: c.school ?? null,
        expressions: used,
        other_expressions: codes.filter((x) => !guide[x])
      })
    }
  )

  server.registerTool(
    'script_get',
    { description: '读用户在软件里写的白话剧本（script.md）。', inputSchema: { episode: episodeArg } },
    async ({ episode }) => text(readPartText(episode, 'script') ?? '（这一集还没有白话剧本）')
  )

  server.registerTool(
    'episode_get',
    { description: '读回整集演出文件，附带按播放顺序排列的节点 ID 和没接进主线的节点。', inputSchema: { episode: episodeArg } },
    async ({ episode }) => {
      try {
        const ep = readEpisode(episode)
        const { ordered, detached } = playOrder(ep)
        return text(
          `播放顺序：${ordered.map((n) => n.id).join(' → ') || '（空）'}\n未接入：${detached.map((n) => n.id).join('、') || '无'}\n\n${serialize(ep)}`
        )
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'nodes_upsert',
    {
      description:
        '提交一批节点（通常是一整场戏）的修改请求，不直接写进剧本：ID 已存在的整体替换，不存在的新增。按播放顺序给出，没写 next 的节点自动接到后一个（选项节点和分支结尾要自己写 next）。用 link_after 可以把这批节点插到某个节点后面：原来那个节点的 next 指向这批的第一个，这批最后一个若没写 next 就接上原来的后续。返回全部接受后的检查结果。\n\n' +
        FORMAT_HELP,
      inputSchema: {
        episode: episodeArg,
        nodes: z.array(z.record(z.string(), z.unknown())).min(1).describe('节点数组，按播放顺序给出'),
        link_after: z.string().optional().describe('插到这个节点后面'),
        start: z.string().optional().describe('同时把 start 改成这个节点'),
        title: z.string().optional().describe('同时修改本集标题'),
        ...reasonArgs
      }
    },
    async ({ episode, nodes, link_after, start, title, ...reason }) => {
      try {
        for (const n of nodes) {
          const err = checkNodeShape(n)
          if (err) throw new Error(err)
        }
        const ids = nodes.map((n) => n.id as string)
        if (new Set(ids).size !== ids.length) throw new Error('这批节点里有重复的 ID')

        return text(
          propose(episode, reason, (ep) => {
            const incoming = nodes as unknown as StoryNode[]
            for (let i = 0; i < incoming.length - 1; i++) if (incoming[i].next === undefined && incoming[i].type !== 'choice') incoming[i].next = incoming[i + 1].id
            if (link_after) {
              const anchor = ep.nodes.find((n) => n.id === link_after)
              if (!anchor) throw new Error(`link_after 指向的节点 ${link_after} 不存在`)
              const oldNext = anchor.next ?? null
              anchor.next = incoming[0].id
              const last = incoming[incoming.length - 1]
              if (last.next === undefined) last.next = oldNext
            }
            const byId = new Map(incoming.map((n) => [n.id, n]))
            const replaced = ep.nodes.map((n) => byId.get(n.id) ?? n)
            const added = incoming.filter((n) => !ep.nodes.some((o) => o.id === n.id))
            ep.nodes = [...replaced, ...added]
            if (start) ep.start = start
            if (!ep.start) ep.start = incoming[0].id
            if (title) ep.title = title
          })
        )
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'node_update',
    {
      description: '提交只改某个节点部分字段的修改请求，不用整场重交。patch 里写 null 表示清空该字段（id 和 type 不能改）。返回全部接受后的检查结果。',
      inputSchema: {
        episode: episodeArg,
        node_id: z.string(),
        patch: z.record(z.string(), z.unknown()),
        ...reasonArgs
      }
    },
    async ({ episode, node_id, patch, ...reason }) => {
      try {
        if ('id' in patch || 'type' in patch) throw new Error('不能用 node_update 改 id 或 type，请删掉重建')
        return text(
          propose(episode, reason, (ep) => {
            const node = ep.nodes.find((n) => n.id === node_id) as Record<string, unknown> | undefined
            if (!node) throw new Error(`节点 ${node_id} 不存在；如果是自己待审批请求里新增的，填 proposal 参数`)
            for (const [k, val] of Object.entries(patch)) {
              if (val === null && k !== 'next' && k !== 'speaker' && k !== 'bgm') delete node[k]
              else node[k] = val
            }
          })
        )
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'nodes_delete',
    {
      description: '提交删除节点的修改请求，通过后指向它的连线自动接到它的下一个节点，不会断链。',
      inputSchema: { episode: episodeArg, ids: z.array(z.string()).min(1), ...reasonArgs }
    },
    async ({ episode, ids, ...reason }) => {
      try {
        return text(
          propose(episode, reason, (ep) => {
            const gone = new Set(ids)
            const missing = ids.filter((id) => !ep.nodes.some((n) => n.id === id))
            if (missing.length) throw new Error(`这些节点不存在：${missing.join('、')}`)
            const byId = new Map(ep.nodes.map((n) => [n.id, n]))
            const skip = (id: string | null | undefined): string | null => {
              let cur = id ?? null
              const seen = new Set<string>()
              while (cur && gone.has(cur) && !seen.has(cur)) {
                seen.add(cur)
                cur = byId.get(cur)?.next ?? null
              }
              return cur && gone.has(cur) ? null : cur
            }
            ep.nodes = ep.nodes
              .filter((n) => !gone.has(n.id))
              .map((n) => ({
                ...n,
                next: n.next ? skip(n.next) : n.next,
                ...(n.type === 'choice' ? { options: n.options.map((o) => ({ ...o, next: o.next ? skip(o.next) : o.next })) } : {})
              }) as StoryNode)
            ep.start = skip(ep.start)
          })
        )
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'episode_validate',
    { description: '对整集做程序检查：素材是否存在、说话人是否在场、站位冲突、上下场、连线与必填字段，并估算时长。每条都带修改建议。', inputSchema: { episode: episodeArg } },
    async ({ episode }) => {
      try {
        const v = validateEpisode(readEpisode(episode), assetIndex())
        return text(summary(v, Infinity))
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'episode_preview',
    {
      description: '在软件里跳到某个节点，等画面和台词都显示完，截一张舞台画面（1280×720）给你看，用来自查站位、表情和气泡。',
      inputSchema: { episode: episodeArg, node_id: z.string() }
    },
    async ({ episode, node_id }) => {
      const r = await requestPreview(episode, node_id)
      if (!r.ok || !r.dataUrl) return fail(new Error(r.error ?? '截图失败'))
      const data = r.dataUrl.replace(/^data:image\/png;base64,/, '')
      return { content: [{ type: 'image' as const, data, mimeType: 'image/png' }, { type: 'text' as const, text: `${episode} · ${node_id} 的舞台画面` }] }
    }
  )

  const readComments = (episode: string): Record<string, string> => {
    try {
      return JSON.parse(readPartText(episode, 'comments') ?? '{}') as Record<string, string>
    } catch {
      return {}
    }
  }

  server.registerTool(
    'proposals_get',
    {
      description:
        '查自己提交的修改请求结果：每处改动是待审批、接受还是拒绝，拒绝时用户留的话也在 note 里。被拒绝的地方照 note 重新想，再提交新请求。',
      inputSchema: { episode: episodeArg, status: z.enum(['open', 'closed', 'all']).default('all') }
    },
    async ({ episode, status }) => {
      const list = readReview(episode).proposals.filter((p) => status === 'all' || p.status === status)
      if (!list.length) return text('没有修改请求')
      return json(
        list.map((p) => ({
          id: p.id,
          status: p.status === 'open' ? '待审批' : '已处理',
          task: p.task ?? null,
          reason: p.reason,
          changes: p.changes.map((c) => ({ node_id: c.nodeId, kind: c.kind, decision: c.decision, note: c.note ?? null }))
        }))
      )
    }
  )

  server.registerTool(
    'tasks_get',
    {
      description:
        '读用户派的任务（比如给某段节点加动作）。每条带节点范围和这些节点现在的内容。做完用 nodes_upsert / node_update 提交修改请求，task 参数填任务 ID，用户审批通过后任务自动关闭。',
      inputSchema: { episode: episodeArg, include_done: z.boolean().default(false) }
    },
    async ({ episode, include_done }) => {
      const tasks = readReview(episode).tasks.filter((t) => include_done || t.status === 'open')
      if (!tasks.length) return text('没有待办任务')
      const { ordered } = playOrder(readEpisode(episode))
      return json(
        tasks.map((t) => {
          const a = ordered.findIndex((n) => n.id === t.from)
          const b = ordered.findIndex((n) => n.id === t.to)
          return { id: t.id, text: t.text, status: t.status, from: t.from ?? null, to: t.to ?? null, nodes: a >= 0 ? ordered.slice(a, (b >= a ? b : a) + 1) : [] }
        })
      )
    }
  )

  server.registerTool(
    'comments_get',
    {
      description:
        '读用户的想法：用户在软件里写在台词 ~~ ~~ 之间的话（或节点属性里的留言），每条附上那个节点现在的内容。' +
        '照着想法改对应的节点（表情、动作、气泡、登场退场、特效、台词润色都行），提交修改请求后用 comment_resolve 把这条想法标为已完成。',
      inputSchema: { episode: episodeArg }
    },
    async ({ episode }) => {
      const wishes = Object.entries(readComments(episode)).filter(([, v]) => v.trim())
      if (!wishes.length) return text('没有待处理的想法')
      let nodes: StoryNode[] = []
      try {
        nodes = readEpisode(episode).nodes
      } catch {
      }
      return json(wishes.map(([node_id, wish]) => ({ node_id, wish, node: nodes.find((n) => n.id === node_id) ?? null })))
    }
  )

  server.registerTool(
    'comment_resolve',
    {
      description: '想法处理完以后调用，把这个节点上的想法清掉，软件里也会跟着消失。',
      inputSchema: { episode: episodeArg, node_id: z.string() }
    },
    async ({ episode, node_id }) => {
      const all = readComments(episode)
      if (!(node_id in all)) return text(`${node_id} 上没有想法`)
      delete all[node_id]
      writeFromAgent(episode, 'comments', JSON.stringify(all, null, 2) + '\n')
      return text(`已清掉 ${node_id} 的想法`)
    }
  )

  server.registerTool(
    'selection_get',
    { description: '读用户当前在软件里选中的节点。用户说「改这句」时，用它确定是哪句。', inputSchema: {} },
    async () => {
      if (!selection.nodeId) return text('用户当前没有选中节点')
      try {
        const node = readEpisode(selection.episode).nodes.find((n) => n.id === selection.nodeId)
        return json({ episode: selection.episode, node_id: selection.nodeId, node })
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'episode_render',
    {
      description: '把整集逐帧渲染成 mp4（分辨率按软件设置，默认 1920×1080；60 帧，带 BGM），并输出 srt 字幕。异步进行，立即返回任务 ID，用 render_status 查进度。',
      inputSchema: { episode: episodeArg }
    },
    async ({ episode }) => {
      try {
        const job = startRender(episode)
        return text(`已开始渲染，任务 ID：${job.id}。用 render_status 查进度。`)
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'render_status',
    { description: '查渲染进度；不填 job 时查最近一次。完成后给出 mp4 和 srt 的路径。', inputSchema: { job: z.string().optional() } },
    async ({ job }) => {
      const j = job ? getRenderJob(job) : latestRenderJob()
      if (!j) return fail(new Error(job ? `没有任务 ${job}` : '还没有渲染过'))
      const secs = ((j.finishedAt ?? Date.now()) - j.startedAt) / 1000
      return json({ ...j, elapsed_seconds: Math.round(secs) })
    }
  )

  server.registerTool(
    'episode_list',
    { description: '列出工作区里所有的集（集 ID、标题、节点数），并标出软件当前打开的是哪一集。', inputSchema: {} },
    async () => {
      const dirs = existsSync(WORKSPACE_DIR) ? readdirSync(WORKSPACE_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()) : []
      type Item = { episode: string; title: string | null; nodes: number | null; open: boolean; error?: string }
      const items = dirs.flatMap((d): Item[] => {
        const t = readPartText(d.name, 'episode')
        if (t === null) return []
        try {
          const ep = JSON.parse(t) as Episode
          return [{ episode: d.name, title: ep.title ?? null, nodes: ep.nodes.length, open: d.name === currentEpisode() }]
        } catch {
          return [{ episode: d.name, title: null, nodes: null, open: d.name === currentEpisode(), error: 'episode.json 不是合法 JSON' }]
        }
      })
      return json(items)
    }
  )

  server.registerTool(
    'episode_create',
    {
      description:
        '新建一集空的演出（可同时写剧本）。之后用 nodes_upsert 往里加节点。不是软件当前打开的集也能预览（episode_preview）和渲染（episode_render）。',
      inputSchema: {
        episode: z.string().regex(/^[A-Za-z0-9_-]+$/).describe('集 ID，用字母数字和短横线，如 ep002、my-story'),
        title: z.string().describe('本集标题'),
        script: z.string().optional().describe('白话剧本（markdown），会放进剧本区')
      }
    },
    async ({ episode, title, script }) => {
      try {
        if (readPartText(episode, 'episode') !== null) throw new Error(`${episode} 已经存在；要改它就直接用 nodes_upsert`)
        writeFromAgent(episode, 'script', script ?? `# ${title}\n`)
        writeFromAgent(episode, 'comments', '{}\n')
        writeFromAgent(episode, 'episode', serialize({ episode: nextEpisodeNumber(), title, start: null, nodes: [] }))
        return text(`已新建 ${episode}「${title}」（${join(WORKSPACE_DIR, episode)}）。接着用 nodes_upsert 加节点，episode 参数写 ${episode}。`)
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'official_search',
    {
      description: '按标题或段号查官方剧情（日服）。返回段号、标题和行数；标题是第一行 #title 的文字，没有标题的段落 title 为 null。',
      inputSchema: {
        query: z.string().optional().describe('标题关键词（中文或日文），或段号'),
        limit: z.number().int().min(1).max(200).default(30)
      }
    },
    async ({ query, limit }) => {
      try {
        return json(searchOfficial(query, limit))
      } catch (e) {
        return fail(e)
      }
    }
  )

  server.registerTool(
    'official_import',
    {
      description:
        '把一段官方剧情导入成一集演出：写 workspace/<episode>/episode.json，剧本区放官方原文。没翻译的指令（动作、音效等）记在节点的 official 字段里，并在回执中计数。目标集已存在时要 overwrite: true，这时不会直接覆盖，而是提交一条修改请求等用户审批（要写三段说明），剧本区不变。',
      inputSchema: {
        group: z.number().int().describe('官方剧情段号，用 official_search 查'),
        episode: z.string().regex(/^[A-Za-z0-9_-]+$/).optional().describe('导入成哪一集，默认 official-<段号>'),
        overwrite: z.boolean().default(false).describe('目标集已存在时，提交一条替换整集的修改请求'),
        ...reasonArgs
      }
    },
    async ({ group, episode, overwrite, ...reason }) => {
      try {
        const id = episode ?? `official-${group}`
        const exists = readPartText(id, 'episode') !== null
        if (!overwrite && exists) throw new Error(`${id} 已经有演出文件；要替换就加 overwrite: true 并写三段说明，会提交修改请求等用户审批`)
        const { episode: ep, report, script } = convertOfficial(group)
        const unsupported = Object.entries(report.unsupported)
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => `${k}×${n}`)
          .join('、')
        const notes = [
          unsupported ? `还没翻译的指令：${unsupported}` : '所有指令都翻译了。',
          report.missing.characters.length ? `缺立绘：${report.missing.characters.join('、')}` : '',
          report.missing.backgrounds.length ? `缺背景：${report.missing.backgrounds.join('、')}` : '',
          Object.keys(report.substituted).length
            ? `缺的素材用相近的代替了：${Object.entries(report.substituted).map(([a, b]) => `${a} → ${b}`).join('、')}`
            : '',
          report.missing.bgm.length ? `缺 BGM：${report.missing.bgm.join('、')}` : '',
          report.missing.sfx.length ? `缺音效：${report.missing.sfx.join('、')}` : ''
        ]
        const size = `共 ${report.nodes} 个节点；中文 ${report.zhLines}/${report.textLines} 行，其余是日文。`
        if (exists) {
          const receipt = propose(id, reason, (draft) => {
            draft.title = ep.title
            draft.start = ep.start
            draft.nodes = ep.nodes
          })
          return text([`第 ${group} 段「${ep.title}」${size}`, ...notes, receipt].filter(Boolean).join('\n'))
        }
        writeFromAgent(id, 'script', script)
        const v = writeEpisode(id, ep)
        return text([`已导入第 ${group} 段「${ep.title}」到 ${id}，${size}`, ...notes, summary(v)].filter(Boolean).join('\n'))
      } catch (e) {
        return fail(e)
      }
    }
  )

  return server
}

let mcpRunning = false

export function mcpInfo(): { url: string; running: boolean } {
  return { url: `http://127.0.0.1:${MCP_PORT}/mcp`, running: mcpRunning }
}

// 无状态模式：每个请求新建一套 server + transport
export function startMcpServer(): void {
  const http = createServer(async (req, res) => {
    if (!req.url?.startsWith('/mcp')) {
      res.writeHead(404).end('Blue Archive Studio MCP：请连接 /mcp')
      return
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' }).end()
      return
    }
    const server = buildServer()
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      // 只接受本机地址，防止网页借 DNS 重绑定调用
      enableDnsRebindingProtection: true,
      allowedHosts: [`127.0.0.1:${MCP_PORT}`, `localhost:${MCP_PORT}`]
    })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    try {
      await server.connect(transport)
      await transport.handleRequest(req, res)
    } catch (e) {
      if (!res.headersSent) res.writeHead(500).end(String(e))
    }
  })
  http.on('error', (e) => console.error(`MCP 服务启动失败（端口 ${MCP_PORT}）：`, e))
  http.listen(MCP_PORT, '127.0.0.1', () => {
    mcpRunning = true
    console.log(`MCP 服务：http://127.0.0.1:${MCP_PORT}/mcp`)
  })
}
