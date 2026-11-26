import { assetUrl, getSfx } from '../assets/manifest'

// 点击音效：所有按钮默认用官方 UI_Button_Touch，按钮写 data-sound 可以换音效，记在本机
const STORE_KEY = 'ba-click-sound'
const VOLUME = 0.35

export function clickSoundOn(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setClickSoundOn(on: boolean): void {
  try {
    localStorage.setItem(STORE_KEY, on ? 'on' : 'off')
  } catch {}
}

function play(id: string): void {
  const sfx = getSfx(id)
  if (!sfx || !clickSoundOn()) return
  const audio = new Audio(assetUrl(sfx.path))
  audio.volume = VOLUME
  void audio.play().catch(() => undefined)
}

export function installClickSound(): void {
  document.addEventListener(
    'click',
    (e) => {
      const button = (e.target as Element | null)?.closest?.<HTMLButtonElement>('button:not(:disabled)')
      if (button) play(button.dataset.sound ?? 'UI_Button_Touch')
    },
    true
  )
}
