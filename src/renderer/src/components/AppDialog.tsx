import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { CdsButton } from '../ui/CdsButton'

const CLOSE_MS = 140
const CloseContext = createContext<() => void>(() => undefined)

// 居中的窗口：背后压暗，不模糊；点空白处或按 Esc 关闭，开关都有过渡
export function AppDialog({ width, height, onClose, children }: { width: number; height: number; onClose: () => void; children: ReactNode }) {
  const [closing, setClosing] = useState(false)
  const done = useRef(onClose)
  done.current = onClose
  const close = useCallback(() => {
    setClosing(true)
    setTimeout(() => done.current(), CLOSE_MS)
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])
  const state = closing ? { 'data-closing': '' } : {}
  return (
    <CloseContext.Provider value={close}>
      <div className="ba-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-6" {...state} onMouseDown={(e) => e.target === e.currentTarget && close()}>
        <div
          className="ba-dialog flex max-h-full w-full flex-col overflow-hidden rounded-xl bg-[var(--cds-surface-1)] shadow-[0_16px_48px_rgba(0,0,0,0.35)] ring-1 ring-[var(--cds-border)]"
          style={{ maxWidth: width, height }}
          {...state}
        >
          {children}
        </div>
      </div>
    </CloseContext.Provider>
  )
}

export function DialogClose() {
  const close = useContext(CloseContext)
  return <CdsButton size="sm" variant="ghost" icon={<X size={16} />} onClick={close} title="关闭（Esc）" />
}
