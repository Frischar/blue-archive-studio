import { useWorkbench, useWorkbenchDispatch } from '../episode/store'

// 左上：白话剧本
export function ScriptPanel() {
  const { script } = useWorkbench()
  const dispatch = useWorkbenchDispatch()

  return (
    <textarea
      value={script}
      onChange={(e) => dispatch({ type: 'script/set', script: e.target.value })}
      spellCheck={false}
      placeholder="在这里写剧情…"
      className="h-full w-full resize-none bg-transparent p-3 text-[13px] leading-relaxed outline-none placeholder:text-[var(--cds-text-muted)]"
    />
  )
}
