import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { MOMO_PACE, typingMs, type MomoChat, type MomoMessage } from '../../../shared/momotalk'
import { playMomoBgm, playMomoSfx, portraitUrl, stopMomoBgm, shortName, stickerUrl, uiUrl } from './momoAssets'
import './momotalk.css'

// 官方样式的 MomoTalk 窗口。两种状态：
// 静态：显示到选中的那条为止（编辑时用）；播放：从头按节奏一条条出来，回复卡片要点一下才继续
// 消息按稳定 ID 增量追加，历史消息不重建、不重播动画

interface Props {
  chat: MomoChat
  upto: number
  playing: boolean
  playId: number
  onEnd: () => void
}

type Block =
  | {
      kind: 'group'
      key: string
      speaker: string | null
      items: { key: string; msg?: MomoMessage; typing?: boolean }[]
    }
  | { kind: 'sensei'; key: string; text?: string; sticker?: string | null }
  | {
      kind: 'reply'
      key: string
      msg: MomoMessage
      live: boolean
      picked: number | null
    }
  | { kind: 'favor'; key: string; msg: MomoMessage }

const wait = (ms: number, alive: () => boolean): Promise<void> => new Promise((res) => setTimeout(() => res(), alive() ? ms : 0))

// 没写字也没贴纸的消息不画气泡
const isBlank = (m: MomoMessage): boolean => (m.kind === 'student' || m.kind === 'sensei') && !m.sticker && !m.text?.trim()

function buildBlocks(
  chat: MomoChat,
  count: number,
  answers: ReadonlyMap<string, number>,
  typing: MomoMessage | null,
  card: { msg: MomoMessage; live: boolean } | null
): Block[] {
  const blocks: Block[] = []
  const speakerOf = (m: MomoMessage): string => m.speaker || chat.student
  const pushStudent = (key: string, speaker: string, item: { key: string; msg?: MomoMessage; typing?: boolean }): void => {
    const last = blocks[blocks.length - 1]
    if (last?.kind === 'group' && last.speaker === speaker) last.items.push(item)
    else blocks.push({ kind: 'group', key, speaker, items: [item] })
  }
  for (const m of chat.messages.slice(0, count)) {
    if (isBlank(m)) continue
    if (m.kind === 'student') pushStudent(m.id, speakerOf(m), { key: m.id, msg: m })
    else if (m.kind === 'sensei')
      blocks.push({
        kind: 'sensei',
        key: m.id,
        text: m.text,
        sticker: m.sticker
      })
    else if (m.kind === 'reply') {
      const i = answers.get(m.id) ?? m.pick ?? 0
      blocks.push({
        kind: 'sensei',
        key: `${m.id}-ans`,
        text: m.options?.[i] ?? ''
      })
    } else if (m.kind === 'favor') blocks.push({ kind: 'favor', key: m.id, msg: m })
  }
  if (typing) pushStudent(typing.id, speakerOf(typing), { key: 'typing', typing: true })
  if (card)
    blocks.push({
      kind: 'reply',
      key: card.msg.id,
      msg: card.msg,
      live: card.live,
      picked: card.live ? null : (card.msg.pick ?? 0)
    })
  return blocks
}

function Avatar({ id }: { id: string | null }) {
  const url = portraitUrl(id)
  const [broken, setBroken] = useState(false)
  return (
    <div className="momo-avatar">
      {url && !broken ? <img src={url} alt="" draggable={false} onError={() => setBroken(true)} /> : <div className="ph bold">{shortName(id).slice(0, 1)}</div>}
    </div>
  )
}

function Content({ text, sticker, cls }: { text?: string; sticker?: string | null; cls: string }) {
  if (sticker)
    return (
      <div className="momo-sticker">
        <img src={stickerUrl(sticker)} alt="" draggable={false} />
      </div>
    )
  return <div className={`momo-bubble ${cls}`}>{text || ' '}</div>
}

export function MomoPreview({ chat, upto, playing, playId, onEnd }: Props) {
  const [count, setCount] = useState(0)
  const [typing, setTyping] = useState<MomoMessage | null>(null)
  const [pending, setPending] = useState<MomoMessage | null>(null)
  const [answers, setAnswers] = useState<Map<string, number>>(new Map())
  const [intro, setIntro] = useState(false)
  const pickRef = useRef<((i: number) => void) | null>(null)
  const streamRef = useRef<HTMLDivElement>(null)
  const chatRef = useRef(chat)
  chatRef.current = chat

  // 播放：每次 playId 变化从头放一遍；停止或卸载时 alive 变 false，剩下的等待直接跳过
  useEffect(() => {
    if (!playing) return
    let alive = true
    const ok = (): boolean => alive
    const run = async (): Promise<void> => {
      const msgs = chatRef.current.messages
      setCount(0)
      setTyping(null)
      setPending(null)
      setAnswers(new Map())
      if (msgs[0]?.bgm) playMomoBgm(msgs[0].bgm)
      setIntro(true)
      playMomoSfx('open')
      await wait(1400, ok)
      if (!alive) return
      setIntro(false)
      await wait(620, ok)
      for (let i = 0; i < msgs.length && alive; i++) {
        const m = msgs[i]
        if (i > 0 && m.bgm !== undefined) playMomoBgm(m.bgm)
        if (isBlank(m)) continue
        if (m.kind === 'favor') await wait(MOMO_PACE.beforeFavor, ok)
        else if (i > 0) await wait(MOMO_PACE.between, ok)
        if (!alive) return
        if (m.kind === 'student') {
          setTyping(m)
          await wait(typingMs(m.sticker ? '' : m.text), ok)
          if (!alive) return
          setTyping(null)
          setCount(i + 1)
          playMomoSfx('bubble')
        } else if (m.kind === 'sensei') {
          setCount(i + 1)
          playMomoSfx('bubble')
        } else if (m.kind === 'reply') {
          setPending(m)
          const picked = await new Promise<number>((res) => (pickRef.current = res))
          pickRef.current = null
          if (!alive) return
          playMomoSfx('select')
          setAnswers((a) => new Map(a).set(m.id, picked))
          setPending(null)
          setCount(i + 1)
          await wait(MOMO_PACE.afterPick, ok)
        } else {
          setCount(i + 1)
          playMomoSfx('notice')
        }
      }
      if (alive) onEnd()
    }
    void run()
    return () => {
      alive = false
      stopMomoBgm()
      pickRef.current?.(0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, playId])

  // 静态：选中的是回复就显示卡片（标出播放时选哪个），否则显示到它为止
  const sel = chat.messages[upto]
  const blocks = playing
    ? buildBlocks(chat, count, answers, typing, pending ? { msg: pending, live: true } : null)
    : sel?.kind === 'reply'
      ? buildBlocks(chat, upto, new Map(), null, { msg: sel, live: false })
      : buildBlocks(chat, upto + 1, new Map(), null, null)

  // 新内容出现时平滑滚到底，不碰已有的消息
  const tail = blocks.map((b) => (b.kind === 'group' ? `${b.key}:${b.items.length}` : b.key)).join('|')
  useLayoutEffect(() => {
    const el = streamRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [tail])

  const deco = (name: string): CSSProperties => ({
    ['--deco' as string]: `url("${uiUrl(name)}")`
  })

  const render = (b: Block): ReactNode => {
    if (b.kind === 'group')
      return (
        <div key={b.key} className="momo-srow momo-in">
          <Avatar id={b.speaker} />
          <div className="momo-sbody">
            <div className="momo-name bold">{shortName(b.speaker)}</div>
            {b.items.map((it, i) =>
              it.typing ? (
                <div key={it.key} className={`momo-bubble student momo-typing ${i === 0 ? 'tail' : ''}`}>
                  <i />
                  <i />
                  <i />
                </div>
              ) : (
                <div key={it.key} className="momo-in">
                  <Content text={it.msg!.text} sticker={it.msg!.sticker} cls={`student ${i === 0 ? 'tail' : ''}`} />
                </div>
              )
            )}
          </div>
        </div>
      )
    if (b.kind === 'sensei')
      return (
        <div key={b.key} className="momo-trow momo-in">
          <Content text={b.text} sticker={b.sticker} cls="sensei" />
        </div>
      )
    if (b.kind === 'reply')
      return (
        <div key={b.key} className="momo-cardwrap momo-in">
          <div className="momo-card" style={deco('Popup_Img_Deco_1.png')}>
            <div className="hd bold">
              <span className="bar" />
              回复
            </div>
            <div className="opts">
              {(b.msg.options ?? []).map((o, i) => (
                <button
                  key={i}
                  data-sound=""
                  className={`momo-opt bold ${b.live ? 'live' : ''} ${b.picked === i ? 'picked' : ''}`}
                  onClick={() => b.live && pickRef.current?.(i)}
                >
                  {o || ' '}
                </button>
              ))}
            </div>
          </div>
        </div>
      )
    return (
      <div key={b.key} className="momo-cardwrap momo-in">
        <div className="momo-card favor" style={deco('Favor_Schedule_Deco.png')}>
          <div className="hd bold">
            <span className="bar" />
            {b.msg.title?.trim() || '羁绊剧情'}
          </div>
          <button data-sound="" className="momo-favor-btn bold">
            {b.msg.text?.trim() || `前往${shortName(b.msg.speaker || chat.student)}的羁绊剧情`}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div key={playing ? `play-${playId}` : 'static'} className={`momo ${playing ? 'pop' : ''}`}>
      <div className={`momo-intro ${intro ? 'show' : ''}`}>
        <div className="row">
          <img src={uiUrl('School_Icon_MomoTalk.png')} alt="" />
          <img src={uiUrl('ImgFont_Momotalk.png')} alt="" />
        </div>
        <div className="sub bold">SCHALE MESSENGER SYSTEM</div>
      </div>
      <div className="momo-top">
        <img className="peach" src={uiUrl('School_Icon_MomoTalk.png')} alt="" />
        <img className="word" src={uiUrl('ImgFont_Momotalk.png')} alt="MomoTalk" />
      </div>
      <div className="momo-head bold">
        <span className="bar" />
        {shortName(chat.student)}
      </div>
      <div ref={streamRef} className="momo-stream" onLoadCapture={() => streamRef.current && (streamRef.current.scrollTop = streamRef.current.scrollHeight)}>
        {blocks.map(render)}
      </div>
    </div>
  )
}
