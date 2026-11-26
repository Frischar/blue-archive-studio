import { BrowserWindow, ipcMain } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import { WORKSPACE_DIR, readPartText, writeFromAgent } from './workspace'
import type { Episode } from '../shared/episode'
import { EMPTY_REVIEW, applyChanges, settle, type Proposal, type ReviewFile, type ReviewTask } from '../shared/review'

// 每集的修改请求和任务存在 review.json，不进演出文件
const reviewFile = (episode: string): string => join(WORKSPACE_DIR, episode, 'review.json')

export function readReview(episode: string): ReviewFile {
  const file = reviewFile(episode)
  if (!existsSync(file)) return structuredClone(EMPTY_REVIEW)
  try {
    return { ...structuredClone(EMPTY_REVIEW), ...(JSON.parse(readFileSync(file, 'utf-8')) as ReviewFile) }
  } catch {
    return structuredClone(EMPTY_REVIEW)
  }
}

export function writeReview(episode: string, review: ReviewFile): void {
  const file = reviewFile(episode)
  mkdirSync(join(WORKSPACE_DIR, episode), { recursive: true })
  writeFileSync(`${file}.tmp`, JSON.stringify(review, null, 2) + '\n', 'utf-8')
  renameSync(`${file}.tmp`, file)
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('review:changed', episode, review)
}

export const nextId = (review: ReviewFile, prefix: string): string => `${prefix}-${++review.seq}`

function findProposal(review: ReviewFile, id: string): Proposal {
  const p = review.proposals.find((x) => x.id === id)
  if (!p) throw new Error(`修改请求 ${id} 不存在`)
  return p
}

// 每集最近处理的一条，撤销时用；只留在内存里，关掉软件就不能撤销了
interface Settled {
  id: string
  before: string | null
  after: string | null
  task: string | null
}
const lastSettled = new Map<string, Settled>()

const sameEpisode = (a: string | null, b: string | null): boolean => a !== null && b !== null && JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b))

// 确认就直接写进剧本，驳回就关掉；excluded 是确认时去掉的几处
function resolve(episode: string, id: string, accept: boolean, excluded: string[]): ReviewFile {
  const review = readReview(episode)
  const p = findProposal(review, id)
  if (p.status !== 'open') throw new Error('这条修改已经处理过了')
  settle(p, accept, excluded)
  const accepted = p.changes.some((c) => c.decision === 'accepted')
  const settled: Settled = { id, before: null, after: null, task: null }
  if (accepted) {
    const text = readPartText(episode, 'episode')
    if (text === null) throw new Error(`${episode} 没有演出文件`)
    const next = applyChanges(JSON.parse(text) as Episode, p.changes, (c) => c.decision === 'accepted')
    settled.before = text
    settled.after = JSON.stringify(next, null, 2) + '\n'
    writeFromAgent(episode, 'episode', settled.after, true)
  }
  p.status = 'closed'
  p.closedAt = Date.now()
  // 关联的任务：有改动被接受就算完成
  const task = review.tasks.find((t) => t.id === p.task)
  if (task && accepted && task.status === 'open') {
    task.status = 'done'
    task.closedAt = Date.now()
    settled.task = task.id
  }
  lastSettled.set(episode, settled)
  writeReview(episode, review)
  return review
}

// 撤销刚才的确认或驳回：剧本退回去，这条修改回到待确认
function undo(episode: string, id: string): ReviewFile {
  const settled = lastSettled.get(episode)
  if (settled?.id !== id) throw new Error('这条修改已经不能撤销了')
  if (settled.before !== null) {
    if (!sameEpisode(readPartText(episode, 'episode'), settled.after)) throw new Error('剧本后来又改过，不能撤销了')
    writeFromAgent(episode, 'episode', settled.before, true)
  }
  const review = readReview(episode)
  const p = findProposal(review, id)
  p.status = 'open'
  delete p.closedAt
  for (const c of p.changes) {
    c.decision = 'pending'
    delete c.note
  }
  const task = review.tasks.find((t) => t.id === settled.task)
  if (task) {
    task.status = 'open'
    delete task.closedAt
  }
  lastSettled.delete(episode)
  writeReview(episode, review)
  return review
}

export function registerReviewIpc(): void {
  ipcMain.handle('review:get', (_e, episode: string) => readReview(episode))
  ipcMain.handle('review:resolve', (_e, episode: string, id: string, accept: boolean, excluded: string[]) => resolve(episode, id, accept, excluded))
  ipcMain.handle('review:undo', (_e, episode: string, id: string) => undo(episode, id))
  // 驳回后补的一句话，AI 用 proposals_get 能读到
  ipcMain.handle('review:note', (_e, episode: string, id: string, note: string) => {
    const review = readReview(episode)
    for (const c of findProposal(review, id).changes) if (c.decision === 'rejected') c.note = note
    writeReview(episode, review)
    return review
  })
  ipcMain.handle('review:task-create', (_e, episode: string, text: string, from?: string | null, to?: string | null) => {
    const review = readReview(episode)
    const task: ReviewTask = { id: nextId(review, 'task'), text, from: from || null, to: to || from || null, status: 'open', createdAt: Date.now() }
    review.tasks.push(task)
    writeReview(episode, review)
    return review
  })
  ipcMain.handle('review:task-close', (_e, episode: string, id: string) => {
    const review = readReview(episode)
    const task = review.tasks.find((t) => t.id === id)
    if (task) {
      task.status = 'done'
      task.closedAt = Date.now()
    }
    writeReview(episode, review)
    return review
  })
}
