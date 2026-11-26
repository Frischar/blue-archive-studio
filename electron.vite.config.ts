import { createReadStream, existsSync, statSync } from 'fs'
import { extname, join, normalize, resolve, sep } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// 素材目录，可用 BA_ASSETS_DIR 覆盖
const ASSETS_DIR = resolve(process.env.BA_ASSETS_DIR ?? 'assets/ba-assets')

const MIME: Record<string, string> = {
  '.json': 'application/json',
  '.csv': 'text/csv; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.atlas': 'text/plain; charset=utf-8',
  '.skel': 'application/octet-stream',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4'
}

// 开发模式素材挂在 /ba-assets/，正式版走主进程的 ba-asset:// 协议
function serveAssets(): Plugin {
  return {
    name: 'ba-assets',
    configureServer(server) {
      server.middlewares.use('/ba-assets', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '/').split('?')[0])
        const file = normalize(join(ASSETS_DIR, rel))
        // 不允许跳出素材目录
        if (!file.startsWith(ASSETS_DIR + sep) || !existsSync(file) || !statSync(file).isFile()) return next()
        res.setHeader('Content-Type', MIME[extname(file).toLowerCase()] ?? 'application/octet-stream')
        createReadStream(file).pipe(res)
      })
    }
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    define: { __BA_ASSETS_DIR__: JSON.stringify(ASSETS_DIR) }
  },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: {
    resolve: { alias: { '@': resolve('src/renderer/src') } },
    plugins: [react(), serveAssets()]
  }
})
