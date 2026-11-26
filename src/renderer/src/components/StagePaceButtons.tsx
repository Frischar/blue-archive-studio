import { useState, type MouseEvent } from 'react'

const STORE_KEY = 'ba-stage-pace'

export interface StagePace {
  auto: boolean
  fast: boolean
  setAuto: (v: boolean) => void
  setFast: (v: boolean) => void
}

function readPace(): { auto: boolean; fast: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as { auto?: boolean; fast?: boolean }
    return { auto: v.auto ?? true, fast: v.fast ?? false }
  } catch {
    return { auto: true, fast: false }
  }
}

// AUTO：台词播完自动进下一句，关掉时点一下才走；2X：打字和停顿加倍。记在本机，预览和放映共用
export function useStagePace(): StagePace {
  const [pace, setPace] = useState(readPace)
  const save = (patch: Partial<{ auto: boolean; fast: boolean }>): void =>
    setPace((cur) => {
      const next = { ...cur, ...patch }
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  return { ...pace, setAuto: (auto) => save({ auto }), setFast: (fast) => save({ fast }) }
}

function PaceButton({ label, on, title, scale, onToggle }: { label: string; on: boolean; title: string; scale: number; onToggle: () => void }) {
  const click = (e: MouseEvent): void => {
    e.stopPropagation()
    onToggle()
  }
  return (
    <button
      type="button"
      title={title}
      onClick={click}
      onPointerDown={(e) => e.stopPropagation()}
      className="flex items-center justify-center font-bold italic transition-[transform,color] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:[--press:0.93]"
      style={{
        width: 126 * scale,
        height: 52 * scale,
        fontSize: 30 * scale,
        fontFamily: "'BA UI', 'BA Rounded Bold', sans-serif",
        transform: 'skewX(-10deg) scale(var(--press, 1))',
        borderRadius: 5 * scale,
        background: on ? 'linear-gradient(115deg, #F6E94B 68%, #FBF07A 68%)' : '#fff',
        boxShadow: `0 ${2 * scale}px ${5 * scale}px rgba(20,40,60,0.35)`,
        color: on ? '#4B2116' : '#2D4664'
      }}
    >
      <span style={{ transform: 'skewX(10deg)' }}>{label}</span>
    </button>
  )
}

// 舞台右上角的按钮，叠在画面上，不进导出的视频。尺寸、颜色取自官方 UIScenarioNew 的 AutoBtn / MenuButton（1440 高 → 舞台 720 高）
export function StagePaceButtons({ pace, scale }: { pace: StagePace; scale: number }) {
  return (
    <div className="absolute z-10 flex" style={{ top: 20 * scale, right: 18 * scale, gap: 20 * scale }}>
      <PaceButton
        label="AUTO"
        on={pace.auto}
        scale={scale}
        title={pace.auto ? 'AUTO：开，台词播完自动进下一句' : 'AUTO：关，点一下画面才进下一句'}
        onToggle={() => pace.setAuto(!pace.auto)}
      />
      <PaceButton
        label="2X"
        on={pace.fast}
        scale={scale}
        title={pace.fast ? '2X：开，打字和停顿加倍' : '2X：关'}
        onToggle={() => pace.setFast(!pace.fast)}
      />
    </div>
  )
}
