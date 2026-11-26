import { loadOfficialAnim } from './stage/officialAnim'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { loadFonts, loadManifest } from './assets/manifest'
import './index.css'
import './theme'
import { installClickSound } from './ui/clickSound'

const withTimeout = <T,>(name: string, task: Promise<T>, ms: number): Promise<T | undefined> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`${name}超过 ${ms / 1000} 秒未完成，先显示界面`)
      resolve(undefined)
    }, ms)
  })
  return Promise.race([task.finally(() => clearTimeout(timer)), timeout])
}

// 先读素材清单和字体再渲染；读不到时舞台用占位画法和系统字体
void withTimeout('读取素材清单', loadManifest(), 8000).then(async (m) => {
  if (!m) console.warn('没有读到素材清单 manifest.json，舞台改用占位图')
  await Promise.all([withTimeout('加载字体', loadFonts(), 5000), withTimeout('加载官方动画数据', loadOfficialAnim(), 5000)])
  installClickSound()
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
})
