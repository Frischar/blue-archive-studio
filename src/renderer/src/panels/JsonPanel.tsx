import { useEffect, useMemo, useRef, useState } from 'react'
import { useWorkbench, useWorkbenchDispatch } from '../episode/store'
import { parseEpisode } from '../episode/parse'

const LINE_H = 18
const PAD = 12
function nodeRanges(text: string): Map<string, [number, number]> {
  const lines = text.split('\n')
  const out = new Map<string, [number, number]>()
  lines.forEach((line, i) => {
    const m = /^(\s*)"id":\s*"([^"]+)"/.exec(line)
    if (!m) return
    const indent = m[1].length - 2
    if (indent < 0) return
    const open = ' '.repeat(indent) + '{'
    const close = new RegExp(`^ {${indent}}\\},?\\s*$`)
    let start = i
    while (start > 0 && lines[start] !== open) start--
    let end = i
    while (end < lines.length - 1 && !close.test(lines[end])) end++
    if (lines[start] === open) out.set(m[2], [start, end])
  })
  return out
}

// 左下：演出文件原文。可直接编辑，合法时实时生效；选中节点时跳到对应位置
export function JsonPanel() {
  const { episode, selectedNodeId } = useWorkbench()
  const dispatch = useWorkbenchDispatch()
  const formatted = useMemo(() => JSON.stringify(episode, null, 2), [episode])

  const [draft, setDraft] = useState(formatted)
  const [error, setError] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const [scrollTop, setScrollTop] = useState(0)
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!focused && !error) setDraft(formatted)
  }, [formatted, focused, error])

  const ranges = useMemo(() => nodeRanges(draft), [draft])
  const range = selectedNodeId ? ranges.get(selectedNodeId) : undefined

  useEffect(() => {
    const el = ref.current
    if (!el || focused || !range) return
    el.scrollTop = Math.max(0, range[0] * LINE_H - LINE_H * 2)
  }, [selectedNodeId, range?.[0]])

  const onChange = (text: string): void => {
    setDraft(text)
    const { episode: ep, error: err } = parseEpisode(text)
    setError(err ?? null)
    if (ep) dispatch({ type: 'episode/set', episode: ep })
  }

  const syncCaret = (): void => {
    const el = ref.current
    if (!el) return
    const line = el.value.slice(0, el.selectionStart).split('\n').length - 1
    for (const [id, [s, e]] of ranges) {
      if (line >= s && line <= e) {
        if (id !== selectedNodeId) dispatch({ type: 'select', nodeId: id })
        return
      }
    }
  }

  return (
    <div className="relative flex h-full flex-col">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {range && (
          <div
            className="pointer-events-none absolute inset-x-0 border-l-2 border-[var(--cds-clay)] bg-[var(--cds-fill-brand-subtle)]"
            style={{ top: PAD + range[0] * LINE_H - scrollTop, height: (range[1] - range[0] + 1) * LINE_H }}
          />
        )}
        <textarea
          ref={ref}
          value={draft}
          wrap="off"
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onClick={syncCaret}
          onKeyUp={syncCaret}
          className="relative h-full w-full resize-none whitespace-pre bg-transparent font-mono text-[11.5px] text-[var(--cds-text-secondary)] outline-none"
          style={{ lineHeight: `${LINE_H}px`, padding: PAD }}
        />
      </div>
      {error && (
        <div className="shrink-0 border-t border-[var(--cds-border)] px-3 py-1.5 text-[11px] text-[var(--cds-fill-danger)]">
          格式不对，暂不生效：{error}
        </div>
      )}
    </div>
  )
}
