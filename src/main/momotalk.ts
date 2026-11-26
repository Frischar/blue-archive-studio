import { ipcMain, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { MOMO_ID_RE, type MomoChat, type MomoChatItem } from '../shared/momotalk'
import { ASSETS_DIR } from './paths'
import { WORKSPACE_DIR } from './workspace'

// MomoTalk 对话存在工作区 _momotalk/ 下，一段一个 JSON；剧集列表只认有 episode.json 的文件夹，不会把它当成一集

const chatDir = (): string => join(WORKSPACE_DIR, '_momotalk')

function chatFile(id: string): string {
  if (!MOMO_ID_RE.test(id)) throw new Error(`对话 ID 不合法：${id}`)
  return join(chatDir(), `${id}.json`)
}

function readChat(id: string): MomoChat | null {
  const file = chatFile(id)
  if (!existsSync(file)) return null
  return JSON.parse(readFileSync(file, 'utf-8')) as MomoChat
}

function writeChat(id: string, chat: MomoChat): void {
  mkdirSync(chatDir(), { recursive: true })
  const file = chatFile(id)
  writeFileSync(`${file}.tmp`, JSON.stringify(chat, null, 2) + '\n')
  renameSync(`${file}.tmp`, file)
}

export function listChats(): MomoChatItem[] {
  if (!existsSync(chatDir())) return []
  return readdirSync(chatDir())
    .filter((f) => f.endsWith('.json'))
    .flatMap((f): MomoChatItem[] => {
      const id = f.slice(0, -5)
      if (!MOMO_ID_RE.test(id)) return []
      try {
        const c = readChat(id)!
        return [
          {
            id,
            title: c.title,
            student: c.student,
            count: c.messages.length,
            updatedAt: statSync(chatFile(id)).mtimeMs
          }
        ]
      } catch {
        return []
      }
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

// 素材：圆头像（momotalk/portraits）和聊天贴纸（emoticons/ClanChat_Emoji_*_Jp.png），只给文件名
function listAssets(): { portraits: string[]; stickers: string[] } {
  const ls = (dir: string, re: RegExp): string[] => (existsSync(dir) ? readdirSync(dir).filter((f) => re.test(f)) : [])
  const stickers = ls(join(ASSETS_DIR, 'emoticons'), /^ClanChat_Emoji_\d+_Jp\.png$/).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
  return {
    portraits: ls(join(ASSETS_DIR, 'momotalk/portraits'), /\.png$/i),
    stickers
  }
}

export function registerMomotalkIpc(): void {
  ipcMain.handle('momotalk:list', () => listChats())
  ipcMain.handle('momotalk:load', (_e, id: string) => readChat(id))
  ipcMain.handle('momotalk:save', (_e, id: string, chat: MomoChat) => writeChat(id, chat))
  ipcMain.handle('momotalk:create', (_e, student: string, title: string): string => {
    let n = 1
    while (existsSync(chatFile(`chat${n}`))) n++
    const id = `chat${n}`
    writeChat(id, { title, student, messages: [] })
    return id
  })
  // 删除走废纸篓，误删还能找回来
  ipcMain.handle('momotalk:trash', async (_e, id: string) => {
    const file = chatFile(id)
    if (existsSync(file)) await shell.trashItem(file)
  })
  ipcMain.handle('momotalk:assets', () => listAssets())
}
