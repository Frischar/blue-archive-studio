import { useEffect, useMemo, useRef, useState } from 'react'
import { PanelGroup, Panel as ResizablePanel } from 'react-resizable-panels'
import { ChevronLeft, ChevronRight, Copy, Heart, MessageSquare, MessageSquareReply, Play, Plus, Square, Trash2, Undo2, Volume2, VolumeX } from 'lucide-react'
import { CdsButton } from '../ui/CdsButton'
import { SegmentedControl } from '../ui/SegmentedControl'
import { Placeholder } from '../components/Panel'
import { DockCard, DockHandle } from '../components/Dock'
import { AssetBrowser, type BrowserKind } from '../panels/AssetBrowser'
import { ASSET_MIME } from '../episode/useApplyAsset'
import { bgmName } from '../assets/labels'
import { castOf, newMessageId, type MomoChat, type MomoChatItem, type MomoKind, type MomoMessage } from '../../../shared/momotalk'
import { fullName, getStickers, loadMomoAssets, setMomoMuted, shortName } from './momoAssets'
import { MomoPreview } from './MomoPreview'
import { ChatJson, ChatList, Composer, MessageList, MessageProps, readDrop, SENSEI, type AssetDrop } from './MomoEditor'

// MomoTalk 页面，排法和工作台一样：
// 左上对话 / 素材，左下对话脚本（JSON）；中上消息（像节点），中下消息属性；右边预览
// 对话存在工作区 _momotalk/ 下，改动自动保存

const MOMO_KINDS: { id: BrowserKind; label: string }[] = [
  { id: 'character', label: '角色' },
  { id: 'bgm', label: 'BGM' },
  { id: 'sticker', label: '贴纸' }
]

const typing = (): boolean => {
  const el = document.activeElement
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable)
}

export function MomoTalkPage() {
  const api = window.electronAPI?.momotalk
  const [ready, setReady] = useState(false)
  const [items, setItems] = useState<MomoChatItem[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [chat, setChat] = useState<MomoChat | null>(null)
  const [selId, setSelId] = useState<string | null>(null)
  // 从工具栏新加的消息，属性面板把光标放进去
  const [focusProps, setFocusProps] = useState(false)
  const [leftView, setLeftView] = useState<'chats' | 'assets'>('chats')
  const [creating, setCreating] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [playId, setPlayId] = useState(0)
  const [soundOn, setSoundOn] = useState(false)
  const [past, setPast] = useState<MomoChat[]>([])
  const [error, setError] = useState<string | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastPush = useRef({ at: 0, key: '' })

  useEffect(() => setMomoMuted(!soundOn), [soundOn])
  useEffect(() => () => setMomoMuted(true), [])

  const reload = async (): Promise<MomoChatItem[]> => {
    const list = (await api?.list()) ?? []
    setItems(list)
    return list
  }

  useEffect(() => {
    void (async () => {
      await loadMomoAssets()
      const list = await reload()
      if (list[0]) await open(list[0].id)
      setReady(true)
    })().catch((e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 再点一下当前对话：取消选中消息，右边改对话本身（标题、学生）
  const open = async (id: string): Promise<void> => {
    if (id === currentId) return setSelId(null)
    flush()
    const c = await api?.load(id)
    if (!c) return
    setPlaying(false)
    setCurrentId(id)
    setChat(c)
    chatRef.current = c
    setPast([])
    setSelId(c.messages[c.messages.length - 1]?.id ?? null)
  }

  // 改动 400 毫秒后自动保存；切换对话前先把没存的存掉
  const pending = useRef<{ id: string; chat: MomoChat } | null>(null)
  const flush = (): void => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const p = pending.current
    pending.current = null
    if (p)
      void api
        ?.save(p.id, p.chat)
        .then(reload)
        .catch((e: Error) => setError(e.message))
  }
  const chatRef = useRef(chat)
  // 每次改动记一步撤销；同一条消息上连续打字（间隔不到 0.8 秒）算一步
  const update = (next: MomoChat, record = true, typingKey = ''): void => {
    const prev = chatRef.current
    if (!currentId || !prev) return
    const last = lastPush.current
    if (record && !(typingKey && typingKey === last.key && Date.now() - last.at < 800)) setPast((p) => [...p.slice(-99), prev])
    lastPush.current = { at: Date.now(), key: typingKey }
    chatRef.current = next
    setChat(next)
    setPlaying(false)
    pending.current = { id: currentId, chat: next }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(flush, 400)
  }
  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const undo = (): void => {
    const prev = past[past.length - 1]
    if (!prev) return
    setPast((p) => p.slice(0, -1))
    setFocusProps(false)
    lastPush.current = { at: 0, key: '' }
    update(prev, false)
    if (!prev.messages.some((m) => m.id === selId)) setSelId(prev.messages[prev.messages.length - 1]?.id ?? null)
  }

  const create = async (student: string): Promise<void> => {
    setCreating(false)
    const id = await api?.create(student, `和${shortName(student)}的对话`)
    if (!id) return
    await reload()
    await open(id)
  }

  const remove = async (id: string): Promise<void> => {
    if (pending.current?.id === id) pending.current = null
    await api?.trash(id)
    const list = await reload()
    if (id === currentId) {
      setChat(null)
      chatRef.current = null
      setCurrentId(null)
      if (list[0]) await open(list[0].id)
    }
  }

  const sel = chat ? chat.messages.findIndex((m) => m.id === selId) : -1

  const insert = (m: MomoMessage, focus: boolean): void => {
    const c = chatRef.current
    if (!c) return
    const i = c.messages.findIndex((x) => x.id === selId)
    const at = i < 0 ? c.messages.length : i + 1
    const messages = [...c.messages]
    messages.splice(at, 0, m)
    update({ ...c, messages })
    setSelId(m.id)
    setFocusProps(focus)
  }

  const add = (kind: MomoKind): void => {
    const c = chatRef.current
    if (!c) return
    const m: MomoMessage = { id: newMessageId(c), kind }
    if (kind === 'student' || kind === 'sensei') m.text = ''
    if (kind === 'reply') {
      m.options = ['', '']
      m.pick = 0
    }
    insert(m, true)
  }

  const send = (speaker: string, text: string): void => {
    const c = chatRef.current
    if (!c) return
    const m: MomoMessage = { id: newMessageId(c), kind: speaker === SENSEI ? 'sensei' : 'student', text }
    if (speaker !== SENSEI && speaker !== c.student) m.speaker = speaker
    insert(m, false)
  }

  const addCast = (id: string): void => {
    const c = chatRef.current
    if (!c || castOf(c).includes(id)) return
    update({ ...c, cast: [...(c.cast ?? []), id] })
  }

  const change = (m: MomoMessage): void => {
    const c = chatRef.current
    const old = c?.messages.find((x) => x.id === m.id)
    if (!c || !old) return
    // 只改了文字类字段就是在打字
    const strip = (x: MomoMessage): string => JSON.stringify({ ...x, text: 0, title: 0, options: x.options?.length })
    update({ ...c, messages: c.messages.map((x) => (x.id === m.id ? m : x)) }, true, strip(old) === strip(m) ? m.id : '')
  }

  const duplicate = (): void => {
    const c = chatRef.current
    const m = c?.messages.find((x) => x.id === selId)
    if (!c || !m) return
    insert({ ...structuredClone(m), id: newMessageId(c) }, false)
  }

  const del = (): void => {
    const c = chatRef.current
    const i = c ? c.messages.findIndex((x) => x.id === selId) : -1
    if (!c || i < 0) return
    update({ ...c, messages: c.messages.filter((_, j) => j !== i) })
    setSelId(c.messages[i + 1]?.id ?? c.messages[i - 1]?.id ?? null)
  }

  const move = (id: string, to: number): void => {
    const c = chatRef.current
    if (!c) return
    const from = c.messages.findIndex((m) => m.id === id)
    if (from < 0) return
    if (from < to) to--
    if (from === to) return
    const messages = [...c.messages]
    const [moved] = messages.splice(from, 1)
    messages.splice(to, 0, moved)
    update({ ...c, messages })
    setSelId(id)
  }

  // 素材用在第 i 条消息上：角色 → 换说话人，BGM → 从这条开始放，贴纸 → 发贴纸
  const applyAsset = (a: AssetDrop, i = sel): string => {
    const c = chatRef.current
    const m = c?.messages[i]
    if (!c || !m) return '先选中一条消息'
    setSelId(m.id)
    if (a.kind === 'character') {
      if (m.kind !== 'student' && m.kind !== 'sensei') return '这条不是聊天消息'
      change({ ...m, kind: 'student', speaker: a.id === c.student ? null : a.id })
      return `第 ${i + 1} 条换成${fullName(a.id)}`
    }
    if (a.kind === 'bgm') {
      change({ ...m, bgm: a.id })
      return `第 ${i + 1} 条开始放 ${bgmName(a.id)}`
    }
    if (a.kind === 'sticker') {
      if (m.kind !== 'student' && m.kind !== 'sensei') return '这条不是聊天消息'
      change({ ...m, sticker: a.id })
      return `第 ${i + 1} 条发贴纸`
    }
    return ''
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || typing()) return
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (e.key === 'd') {
        e.preventDefault()
        duplicate()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const stickers = useMemo(() => (ready ? getStickers() : []), [ready])

  if (!ready && !error) return <Placeholder>读取中…</Placeholder>

  const msgs = chat?.messages ?? []
  const go = (i: number): void => {
    setPlaying(false)
    if (msgs[i]) setSelId(msgs[i].id)
  }

  return (
    <PanelGroup direction="horizontal" autoSaveId="momo-cols-2" className="h-full p-2">
      <ResizablePanel id="momo-col-left" order={1} defaultSize={22} minSize={12} className="min-w-0">
        <PanelGroup direction="vertical" autoSaveId="momo-left-v">
          <DockCard
            id="momo-chats"
            order={1}
            axis="vertical"
            defaultSize={42}
            minSize={10}
            title={leftView === 'chats' ? '对话' : '素材库'}
            extra={
              <>
                {leftView === 'chats' && <CdsButton size="xs" variant="ghost" icon={<Plus size={13} />} onClick={() => setCreating((v) => !v)} />}
                <SegmentedControl
                  size="sm"
                  useFramerMotion={false}
                  className="w-[132px] !h-6"
                  tabs={[
                    { id: 'chats', label: '对话' },
                    { id: 'assets', label: '素材' }
                  ]}
                  value={leftView}
                  onChange={(v) => setLeftView(v as 'chats' | 'assets')}
                />
              </>
            }
          >
            {leftView === 'chats' ? (
              <ChatList
                items={items}
                currentId={currentId}
                chat={chat}
                creating={creating}
                onOpen={(id) => void open(id)}
                onCreate={(id) => void create(id)}
                onCancelCreate={() => setCreating(false)}
                onRemove={(id) => void remove(id)}
              />
            ) : (
              <AssetBrowser kinds={MOMO_KINDS} stickers={stickers} onApply={(a) => applyAsset(a)} />
            )}
          </DockCard>
          <DockHandle axis="vertical" />
          <DockCard id="momo-json" order={2} axis="vertical" defaultSize={58} minSize={10} title="对话脚本">
            {chat ? <ChatJson chat={chat} selId={selId} onSelect={setSelId} onReplace={(c) => update(c)} /> : <Placeholder>{error ?? '没有对话'}</Placeholder>}
          </DockCard>
        </PanelGroup>
      </ResizablePanel>

      <DockHandle axis="horizontal" />

      <ResizablePanel id="momo-col-center" order={2} defaultSize={48} minSize={28} className="min-w-0">
        <PanelGroup direction="vertical" autoSaveId="momo-center-v2">
          <DockCard
            id="momo-messages"
            order={1}
            axis="vertical"
            defaultSize={58}
            minSize={12}
            title="消息"
            extra={
              chat && (
                <>
                  <div className="mr-2 flex items-center gap-0.5">
                    <CdsButton size="xs" variant="ghost" icon={<MessageSquare size={13} />} onClick={() => add('student')}>
                      学生
                    </CdsButton>
                    <CdsButton size="xs" variant="ghost" icon={<MessageSquare size={13} />} onClick={() => add('sensei')}>
                      老师
                    </CdsButton>
                    <CdsButton size="xs" variant="ghost" icon={<MessageSquareReply size={13} />} onClick={() => add('reply')}>
                      回复选项
                    </CdsButton>
                    <CdsButton size="xs" variant="ghost" icon={<Heart size={13} />} onClick={() => add('favor')}>
                      卡片
                    </CdsButton>
                    <span className="mx-1 h-4 w-px bg-[var(--cds-border)]" />
                    <CdsButton size="xs" variant="ghost" icon={<Copy size={13} />} disabled={sel < 0} onClick={duplicate} title="复制（⌘D）" />
                    <CdsButton size="xs" variant="ghost" icon={<Trash2 size={13} />} disabled={sel < 0} onClick={del} title="删除" />
                    <CdsButton size="xs" variant="ghost" icon={<Undo2 size={13} />} disabled={!past.length} onClick={undo} title="撤销（⌘Z）" />
                  </div>
                  <span className="mr-2 truncate text-[11px] text-[var(--cds-text-muted)]">
                    {chat.title} · {msgs.length} 条
                  </span>
                </>
              )
            }
          >
            {chat ? (
              <MessageList
                chat={chat}
                selId={selId}
                onSelect={(id) => {
                  setPlaying(false)
                  setSelId(id)
                  setFocusProps(false)
                }}
                onMove={move}
                onAsset={(a, i) => applyAsset(a, i)}
                footer={<Composer key={currentId} chat={chat} onSend={send} onAddCast={addCast} />}
              />
            ) : (
              <Placeholder>{error ?? '没有对话'}</Placeholder>
            )}
          </DockCard>
          <DockHandle axis="vertical" />
          <DockCard id="momo-props" order={2} axis="vertical" defaultSize={42} minSize={12} title={sel >= 0 ? '消息属性' : '对话属性'}>
            {chat ? (
              <MessageProps
                chat={chat}
                msg={msgs[sel]}
                index={sel}
                focus={focusProps}
                onChange={change}
                onChat={(c) => update(c, true, c.title !== chat.title ? 'title' : '')}
              />
            ) : (
              <Placeholder>没有对话</Placeholder>
            )}
          </DockCard>
        </PanelGroup>
      </ResizablePanel>

      <DockHandle axis="horizontal" />

      <DockCard
        id="momo-stage"
        order={3}
        axis="horizontal"
        defaultSize={30}
        minSize={18}
        title="预览"
        extra={
          chat && (
            <>
              <span className="mr-2 font-mono text-[11px] text-[var(--cds-text-muted)]">{sel >= 0 ? `${sel + 1} / ${msgs.length}` : `– / ${msgs.length}`}</span>
              <CdsButton size="xs" variant="ghost" icon={<ChevronLeft size={14} />} onClick={() => go(sel - 1)} disabled={sel <= 0} title="上一条" />
              <CdsButton
                size="xs"
                variant="ghost"
                icon={playing ? <Square size={12} /> : <Play size={14} />}
                disabled={!msgs.length}
                onClick={() => {
                  if (playing) return setPlaying(false)
                  flush()
                  setPlayId((n) => n + 1)
                  setPlaying(true)
                }}
              >
                {playing ? '停止' : '播放'}
              </CdsButton>
              <CdsButton
                size="xs"
                variant="ghost"
                icon={<ChevronRight size={14} />}
                onClick={() => go(sel + 1)}
                disabled={sel >= msgs.length - 1}
                title="下一条"
              />
              <CdsButton
                size="xs"
                variant="ghost"
                icon={soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
                onClick={() => setSoundOn((v) => !v)}
                title={soundOn ? '出声：开' : '出声：关'}
              />
            </>
          )
        }
      >
        {chat ? (
          <div
            className="flex h-full min-h-0 justify-center bg-[var(--cds-surface-0)] p-3"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(ASSET_MIME)) e.preventDefault()
            }}
            onDrop={(e) => {
              const a = readDrop(e)
              if (!a) return
              e.preventDefault()
              applyAsset(a)
            }}
          >
            <div className="h-full w-full">
              <MomoPreview chat={chat} upto={sel < 0 ? msgs.length - 1 : sel} playing={playing} playId={playId} onEnd={() => undefined} />
            </div>
          </div>
        ) : (
          <Placeholder>没有对话</Placeholder>
        )}
      </DockCard>
    </PanelGroup>
  )
}
