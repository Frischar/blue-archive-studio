export type Theme = 'system' | 'light' | 'dark'

const media = window.matchMedia('(prefers-color-scheme: dark)')
let current: Theme = window.electronAPI?.theme ?? 'system'

function apply(): void {
  document.documentElement.classList.toggle('dark', current === 'dark' || (current === 'system' && media.matches))
}

media.addEventListener('change', apply)
apply()

export function setTheme(theme: Theme): void {
  current = theme
  apply()
}
