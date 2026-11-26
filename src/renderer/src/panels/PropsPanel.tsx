import { useEffect, useState, type ReactNode } from 'react'
import { SegmentedControl } from '../ui/SegmentedControl'
import { Placeholder } from '../components/Panel'
import { getCharacter, getManifest } from '../assets/manifest'
import { NODE_META } from '../episode/nodeMeta'
import { splitNotes } from '../episode/lineEdit'
import { NodeReview } from '../components/ReviewPage'
import { usePlayOrder, useWorkbench, useWorkbenchDispatch } from '../episode/store'
import type { ChoiceNode, MessageNode, MusicNode, StoryNode, VideoNode, ViewNode } from '../episode/types'
import type { Effect } from '../../../shared/effects'

const inputCls =
  'w-full rounded-lg bg-[var(--cds-fill-secondary)] px-2.5 py-1.5 text-[13px] outline-none transition-shadow focus:shadow-[0_0_0_1.5px_var(--cds-clay)] placeholder:text-[var(--cds-text-muted)]'

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between text-[11px] font-medium text-[var(--cds-text-secondary)]">
        {label}
        {hint && <span className="font-normal text-[var(--cds-text-muted)]">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

// 文本输入：本地草稿，失焦或回车时才写回，避免每敲一个字就重放舞台
function TextInput({
  value,
  onCommit,
  multiline,
  placeholder,
  list
}: {
  value: string
  onCommit: (v: string) => void
  multiline?: boolean
  placeholder?: string
  list?: string
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = (): void => {
    if (draft !== value) onCommit(draft)
  }
  if (multiline) {
    return (
      <textarea
        value={draft}
        rows={3}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        className={`${inputCls} resize-none leading-relaxed`}
      />
    )
  }
  return (
    <input
      value={draft}
      placeholder={placeholder}
      list={list}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      className={inputCls}
    />
  )
}

function Select({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      {options.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  )
}

const splitList = (s: string): string[] => s.split(/[,，\s]+/).filter(Boolean)
const orNull = (s: string): string | null => (s.trim() ? s.trim() : null)

function withCurrent(options: [string, string][], value: string): [string, string][] {
  if (!value || options.some(([v]) => v === value)) return options
  return [...options, [value, `${value}（缺素材）`]]
}

const NON_EXPRESSION = /^(Idle_|Eye_)/i

function SpeakerInput({ value, onCommit }: { value: string; onCommit: (v: string | null) => void }) {
  const chars = getManifest()?.characters ?? []
  return (
    <>
      <TextInput value={value} placeholder="留空 = 旁白" onCommit={(v) => onCommit(orNull(v))} list="cast-ids" />
      <datalist id="cast-ids">
        {chars.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name_cn}
          </option>
        ))}
      </datalist>
    </>
  )
}

function MessageFields({ node, patch }: { node: MessageNode; patch: (p: Partial<MessageNode>) => void }) {
  const { comments } = useWorkbench()
  const dispatch = useWorkbenchDispatch()
  const commitText = (v: string): void => {
    const { text, note } = splitNotes(v)
    patch({ text: note ? text.trim() : text })
    if (note) dispatch({ type: 'comment/set', nodeId: node.id, text: [comments[node.id]?.trim(), note].filter(Boolean).join('；') })
  }
  const char = node.speaker ? getCharacter(node.speaker) : undefined
  const expressions: [string, string][] = [
    ['', '默认'],
    ...(char?.animations ?? []).filter((a) => !NON_EXPRESSION.test(a)).map((a): [string, string] => [a, a])
  ]
  const emoticons: [string, string][] = [['', '无'], ...(getManifest()?.emoticons ?? []).map((e): [string, string] => [e.id, e.id])]

  return (
    <>
      <Field label="说话人" hint={node.speaker ? (char ? `${char.name_cn} · ${char.school ?? ''}` : '缺素材') : '旁白'}>
        <SpeakerInput value={node.speaker ?? ''} onCommit={(v) => patch({ speaker: v })} />
      </Field>
      <Field label="台词">
        <TextInput multiline value={node.text} onCommit={commitText} />
      </Field>
      <Field label="表情" hint="说话人的 Spine 动画">
        <Select
          value={node.expression ?? ''}
          options={withCurrent(expressions, node.expression ?? '')}
          onChange={(v) => patch({ expression: orNull(v) })}
        />
      </Field>
      <Field label="气泡">
        <Select
          value={node.emoticon ?? ''}
          options={withCurrent(emoticons, node.emoticon ?? '')}
          onChange={(v) => patch({ emoticon: orNull(v) })}
        />
      </Field>
      <Field label="登场" hint="角色@站位 1~5，逗号分隔">
        <TextInput
          value={(node.enter ?? []).join(', ')}
          placeholder="shiroko@2"
          onCommit={(v) => patch({ enter: splitList(v) })}
        />
      </Field>
      <Field label="退场" hint="角色 ID，逗号分隔">
        <TextInput value={(node.exit ?? []).join(', ')} onCommit={(v) => patch({ exit: splitList(v) })} />
      </Field>
      <Field label="高亮" hint="留空 = 高亮说话人">
        <TextInput value={node.highlight ?? ''} onCommit={(v) => patch({ highlight: orNull(v) })} />
      </Field>
      <JsonField label="动作" hint="hophop / shake / jump / greeting / stiff / closeup …" value={node.act} placeholder='{"shiroko":"hophop"}' onCommit={(v) => patch({ act: v })} />
      <JsonField label="其他人的表情" hint="角色 → 表情" value={node.faces} placeholder='{"hoshino":"03"}' onCommit={(v) => patch({ faces: v })} />
      <JsonField label="其他人的气泡" hint="角色 → 气泡" value={node.emotes} placeholder='{"serika":"Emoticon_Sweat"}' onCommit={(v) => patch({ emotes: v })} />
      <Field label="显示方式">
        <SegmentedControl
          size="sm"
          tabs={[
            { id: 'dialog', label: '对话框' },
            { id: 'center', label: '画面中央' }
          ]}
          value={node.mode ?? 'dialog'}
          onChange={(v) => patch({ mode: v === 'center' ? 'center' : undefined })}
        />
      </Field>
    </>
  )
}

function ViewFields({ node, patch }: { node: ViewNode; patch: (p: Partial<ViewNode>) => void }) {
  return (
    <>
      <Field label="背景">
        <Select
          value={node.bg}
          options={withCurrent(
            (getManifest()?.backgrounds ?? []).map((b): [string, string] => [b.id, b.description ? `${b.description} · ${b.id}` : b.id]),
            node.bg
          )}
          onChange={(v) => patch({ bg: v })}
        />
      </Field>
      <Field label="转场">
        <SegmentedControl
          size="sm"
          tabs={[
            { id: 'fade', label: '淡入' },
            { id: 'cut', label: '硬切' }
          ]}
          value={node.transition ?? 'cut'}
          onChange={(v) => patch({ transition: v as 'fade' | 'cut' })}
        />
      </Field>
    </>
  )
}

function VideoFields({ node, patch }: { node: VideoNode; patch: (p: Partial<VideoNode>) => void }) {
  return (
    <>
      <Field label="视频">
        <TextInput value={node.src} onCommit={(v) => patch({ src: v.trim() })} />
      </Field>
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={!!node.skippable} onChange={(e) => patch({ skippable: e.target.checked })} className="accent-[var(--cds-clay)]" />
        可跳过
      </label>
    </>
  )
}

function MusicFields({ node, patch }: { node: MusicNode; patch: (p: Partial<MusicNode>) => void }) {
  return (
    <>
      <Field label="BGM">
        <Select
          value={node.bgm ?? ''}
          options={withCurrent(
            [
              ['', '停止 BGM'],
              ...(getManifest()?.bgm ?? []).map((b): [string, string] => [b.id, b.title ? `${b.title} · ${b.id}` : b.id])
            ],
            node.bgm ?? ''
          )}
          onChange={(v) => patch({ bgm: orNull(v) })}
        />
      </Field>
      <Field label="淡入秒数">
        <TextInput
          value={node.fade == null ? '' : String(node.fade)}
          onCommit={(v) => patch({ fade: v.trim() ? Number(v) || 0 : null })}
        />
      </Field>
    </>
  )
}

function JsonField<T>({ label, hint, value, placeholder, onCommit }: { label: string; hint: string; value: T | undefined; placeholder: string; onCommit: (v: T | undefined) => void }) {
  const text = value && Object.keys(value).length ? JSON.stringify(value) : ''
  const [draft, setDraft] = useState(text)
  const [bad, setBad] = useState(false)
  useEffect(() => {
    setDraft(text)
    setBad(false)
  }, [text])
  const commit = (): void => {
    if (draft === text) return
    if (!draft.trim()) {
      setBad(false)
      onCommit(undefined)
      return
    }
    try {
      onCommit(JSON.parse(draft) as T)
      setBad(false)
    } catch {
      setBad(true)
    }
  }
  return (
    <Field label={label} hint={bad ? 'JSON 写错了，没有保存' : hint}>
      <input
        value={draft}
        spellCheck={false}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        className={`${inputCls} font-mono text-[11.5px] ${bad ? 'shadow-[0_0_0_1.5px_#e5484d]' : ''}`}
      />
    </Field>
  )
}

function FxField({ value, onCommit }: { value: Effect[] | undefined; onCommit: (v: Effect[] | undefined) => void }) {
  const text = value?.length ? JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ') : ''
  const [draft, setDraft] = useState(text)
  const [bad, setBad] = useState(false)
  useEffect(() => {
    setDraft(text)
    setBad(false)
  }, [text])
  const commit = (): void => {
    if (draft === text) return
    if (!draft.trim()) {
      setBad(false)
      onCommit(undefined)
      return
    }
    try {
      const parsed = JSON.parse(draft)
      const list = Array.isArray(parsed) ? parsed : [parsed]
      setBad(false)
      onCommit(list as Effect[])
    } catch {
      setBad(true)
    }
  }
  return (
    <Field label="特效" hint={bad ? 'JSON 写错了，没有保存' : 'title / place / shake / flash / fade / tone / wait'}>
      <textarea
        value={draft}
        rows={2}
        spellCheck={false}
        placeholder='[{"type":"shake"}]'
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        className={`${inputCls} resize-none font-mono text-[11.5px] leading-relaxed ${bad ? 'shadow-[0_0_0_1.5px_#e5484d]' : ''}`}
      />
    </Field>
  )
}

function ChoiceFields({ node, patch }: { node: ChoiceNode; patch: (p: Partial<StoryNode>) => void }) {
  const dispatch = useWorkbenchDispatch()
  const setOption = (i: number, text: string): void => patch({ options: node.options.map((o, k) => (k === i ? { ...o, text } : o)) } as Partial<StoryNode>)
  const btn = 'shrink-0 rounded-md px-1.5 py-1 text-[11px] text-[var(--cds-text-secondary)] hover:bg-[var(--cds-fill-ghost-hover)]'
  return (
    <>
      {node.options.map((o, i) => (
        <Field key={i} label={`选项 ${i + 1}`} hint={o.next ? `分支从 ${o.next} 开始` : '没有分支，直接到汇合'}>
          <div className="flex items-center gap-1">
            <TextInput value={o.text} placeholder="老师说的话" onCommit={(v) => setOption(i, v)} />
            <button type="button" className={btn} title="在这条分支开头写一句台词" onClick={() => dispatch({ type: 'node/insert', kind: 'message', after: node.id, option: i })}>
              写台词
            </button>
            {node.options.length > 1 && (
              <button type="button" className={btn} title="删掉这个选项（分支节点留在未接入里）" onClick={() => patch({ options: node.options.filter((_, k) => k !== i) } as Partial<StoryNode>)}>
                删
              </button>
            )}
          </div>
        </Field>
      ))}
      <button type="button" className={`${btn} self-start`} onClick={() => patch({ options: [...node.options, { text: `选项${node.options.length + 1}` }] } as Partial<StoryNode>)}>
        + 加一个选项
      </button>
      <div className="text-[11px] text-[var(--cds-text-muted)]">所有分支走完回到：{node.next ?? '（结束）'}</div>
    </>
  )
}

// 右侧：选中节点的属性，改动直接写回演出文件
export function PropsPanel() {
  const { episode, selectedNodeId, comments } = useWorkbench()
  const dispatch = useWorkbenchDispatch()
  const { ordered } = usePlayOrder()
  const node = episode.nodes.find((n) => n.id === selectedNodeId)

  if (!node) return <Placeholder>在节点里选中一个节点</Placeholder>

  const meta = NODE_META[node.type]
  const Icon = meta.icon
  const index = ordered.findIndex((n) => n.id === node.id)
  const patch = (p: Partial<StoryNode>): void => dispatch({ type: 'node/update', nodeId: node.id, patch: p })

  return (
    <div key={node.id} className="flex flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-md" style={{ background: `${meta.color}26`, color: meta.color }}>
          <Icon size={14} />
        </span>
        <span className="text-[13px] font-semibold" style={{ color: meta.color }}>
          {meta.label}
        </span>
        <span className="font-mono text-[11px] text-[var(--cds-text-muted)]">{node.id}</span>
        <span className="ml-auto font-mono text-[11px] text-[var(--cds-text-muted)]">
          {index >= 0 ? `#${index + 1}` : '未接入'}
        </span>
      </div>

      <NodeReview nodeId={node.id} />

      {node.type === 'message' && <MessageFields node={node} patch={patch} />}
      {node.type === 'view' && <ViewFields node={node} patch={patch} />}
      {node.type === 'video' && <VideoFields node={node} patch={patch} />}
      {node.type === 'music' && <MusicFields node={node} patch={patch} />}
      {node.type === 'choice' && <ChoiceFields node={node} patch={patch} />}
      {node.type !== 'video' && <FxField value={node.fx} onCommit={(fx) => patch({ fx })} />}
      {node.type !== 'video' && (
        <Field label="音效" hint="节点开始时放，如 SE_DoorClose_01">
          <TextInput value={node.sound ?? ''} placeholder="不放" onCommit={(v) => patch({ sound: orNull(v) })} />
        </Field>
      )}
      {node.official && (
        <Field label="官方原文" hint="导入时没翻译的指令，只读">
          <pre className="whitespace-pre-wrap rounded-lg bg-[var(--cds-fill-secondary)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--cds-text-muted)]">{node.official}</pre>
        </Field>
      )}

      {node.type !== 'choice' && <div className="text-[11px] text-[var(--cds-text-muted)]">下一个：{node.next ?? '（结束）'}</div>}

      <div className="mt-1 border-t border-[var(--cds-border)] pt-3">
        <Field label="对 AI 的想法" hint="不写进剧情脚本">
          <TextInput
            multiline
            value={comments[node.id] ?? ''}
            placeholder="比如：这句表情改成无奈一点。台词里 ~~ ~~ 之间的话也会存到这里"
            onCommit={(v) => dispatch({ type: 'comment/set', nodeId: node.id, text: v })}
          />
        </Field>
      </div>
    </div>
  )
}
