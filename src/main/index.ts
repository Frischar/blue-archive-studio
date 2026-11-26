import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, shell } from 'electron'
import { join, normalize, sep } from 'path'
import { pathToFileURL } from 'url'
import { pickWorkspaceDir, registerLibraryIpc, registerWorkspaceIpc, WORKSPACE_DIR } from './workspace'
import { ASSETS_DIR, isValidAssetsDir, setAssetsDir } from './paths'
import { startMcpServer } from './mcp'
import { interruptRender, registerRenderIpc, renderCleanup } from './render'
import { registerReviewIpc } from './review'
import { registerMomotalkIpc } from './momotalk'
import { applySavedTheme, registerSettingsIpc } from './settings'

app.setName('Blue Archive Studio')


// 正式版通过 ba-asset://local/<相对路径> 读素材，需在 ready 前登记
protocol.registerSchemesAsPrivileged([
  { scheme: 'ba-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
])

function registerAssetProtocol(): void {
  protocol.handle('ba-asset', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname)
    const file = normalize(join(ASSETS_DIR, rel))
    if (!file.startsWith(ASSETS_DIR + sep)) return new Response('越界路径', { status: 403 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

function titleBarOverlay(): Electron.TitleBarOverlay {
  const dark = nativeTheme.shouldUseDarkColors
  return { color: dark ? '#151515' : '#fcfcfb', symbolColor: dark ? '#f5f5f5' : '#151515', height: 45 }
}

function createMainWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin'
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 680,
    show: false,
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 16, y: 16 },
    ...(isMac ? {} : { titleBarOverlay: titleBarOverlay() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#151515' : '#fcfcfb',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: false
    }
  })

  win.once('ready-to-show', () => win.show())
  win.webContents.on('did-start-loading', interruptRender)
  win.webContents.on('render-process-gone', interruptRender)
  win.on('closed', interruptRender)
  win.webContents.once('did-finish-load', () => {
    setTimeout(() => {
      if (!win.isDestroyed() && !win.isVisible()) win.show()
    }, 3000)
  })
  if (!isMac) {
    const onTheme = (): void => win.setTitleBarOverlay(titleBarOverlay())
    nativeTheme.on('updated', onTheme)
    win.on('closed', () => nativeTheme.off('updated', onTheme))
  }

  win.on('enter-full-screen', () => win.webContents.send('window:fullscreen', true))
  win.on('leave-full-screen', () => win.webContents.send('window:fullscreen', false))

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

ipcMain.handle('window:get-fullscreen', (e) => {
  return BrowserWindow.fromWebContents(e.sender)?.isFullScreen() ?? false
})

async function pickAssetsDir(): Promise<{ success: boolean; dir: string; error?: string }> {
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]
  const res = await dialog.showOpenDialog(win, {
    title: '选择 Blue Archive 资源包目录 (含 manifest.json)',
    defaultPath: isValidAssetsDir(ASSETS_DIR) ? ASSETS_DIR : undefined,
    properties: ['openDirectory']
  })
  if (res.canceled || !res.filePaths[0]) {
    return { success: false, dir: ASSETS_DIR }
  }
  const chosen = res.filePaths[0]
  if (!isValidAssetsDir(chosen)) {
    dialog.showErrorBox('目录无效', '所选目录中未找到 manifest.json 素材清单，请选择正确的资源包文件夹。')
    return { success: false, dir: ASSETS_DIR, error: '缺少 manifest.json' }
  }
  setAssetsDir(chosen)
  if (win) win.webContents.reload()
  return { success: true, dir: chosen }
}

ipcMain.handle('assets:get-dir', () => ASSETS_DIR)
ipcMain.handle('assets:has-valid-dir', () => isValidAssetsDir(ASSETS_DIR))
ipcMain.handle('assets:pick-dir', () => pickAssetsDir())

function setupAppMenu(): void {
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const, label: `关于 ${app.name}` },
              { type: 'separator' as const },
              {
                label: '选择剧本工作区目录...',
                accelerator: 'CmdOrCtrl+Shift+O',
                click: async (): Promise<void> => {
                  await pickWorkspaceDir()
                }
              },
              {
                label: '在访达中打开当前工作区',
                accelerator: 'CmdOrCtrl+Shift+R',
                click: async (): Promise<void> => {
                  await shell.openPath(WORKSPACE_DIR)
                }
              },
              {
                label: '选择资源包目录...',
                accelerator: 'CmdOrCtrl+O',
                click: async (): Promise<void> => {
                  await pickAssetsDir()
                }
              },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const, label: '隐藏' },
              { role: 'hideOthers' as const, label: '隐藏其他' },
              { role: 'unhide' as const, label: '全部显示' },
              { type: 'separator' as const },
              { role: 'quit' as const, label: '退出' }
            ]
          }
        ]
      : [
          {
            label: '文件',
            submenu: [
              {
                label: '选择剧本工作区目录...',
                accelerator: 'CmdOrCtrl+Shift+O',
                click: async (): Promise<void> => {
                  await pickWorkspaceDir()
                }
              },
              {
                label: '在访达中打开当前工作区',
                accelerator: 'CmdOrCtrl+Shift+R',
                click: async (): Promise<void> => {
                  await shell.openPath(WORKSPACE_DIR)
                }
              },
              {
                label: '选择资源包目录...',
                accelerator: 'CmdOrCtrl+O',
                click: async (): Promise<void> => {
                  await pickAssetsDir()
                }
              },
              { type: 'separator' as const },
              { role: 'quit' as const, label: '退出' }
            ]
          }
        ]),
    {
      label: '编辑',
      submenu: [
        { role: 'undo' as const, label: '撤销' },
        { role: 'redo' as const, label: '重做' },
        { type: 'separator' as const },
        { role: 'cut' as const, label: '剪切' },
        { role: 'copy' as const, label: '复制' },
        { role: 'paste' as const, label: '粘贴' },
        { role: 'selectAll' as const, label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload' as const, label: '重新加载' },
        { role: 'forceReload' as const, label: '强制重新加载' },
        { role: 'toggleDevTools' as const, label: '开发者工具' },
        { type: 'separator' as const },
        { role: 'togglefullscreen' as const, label: '切换全屏' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize' as const, label: '最小化' },
        { role: 'zoom' as const, label: '缩放' },
        { role: 'close' as const, label: '关闭' }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.whenReady().then(() => {
  if (!isValidAssetsDir(ASSETS_DIR)) {
    const res = dialog.showOpenDialogSync({
      title: '请选择 Blue Archive 资源包目录 (含 manifest.json)',
      message: '未找到游戏素材库：请选择包含 manifest.json 的素材文件夹。',
      properties: ['openDirectory']
    })
    if (res && res[0] && isValidAssetsDir(res[0])) {
      setAssetsDir(res[0])
    }
  }
  applySavedTheme()
  setupAppMenu()
  registerAssetProtocol()
  registerWorkspaceIpc()
  registerLibraryIpc()
  registerRenderIpc()
  registerReviewIpc()
  registerMomotalkIpc()
  registerSettingsIpc()
  startMcpServer()
  createMainWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

// 渲染到一半退出：等临时文件清完再走
app.on('will-quit', (e) => {
  const pending = renderCleanup()
  if (!pending) return
  e.preventDefault()
  void pending.finally(() => app.quit())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
