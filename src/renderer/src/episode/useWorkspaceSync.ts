import { useEffect, useRef, useState } from 'react'
import { parseEpisode, serializeEpisode } from './parse'
import { useWorkbench, useWorkbenchDispatch } from './store'

export const EPISODE_ID = window.electronAPI?.episode ?? 'ep001'

const SAVE_DELAY = 400

export type SyncStatus =
  | { kind: 'memory' } // 不在 Electron 里（浏览器预览），只存在内存
  | { kind: 'loading' }
  | { kind: 'saved'; at: number }
  | { kind: 'saving' }
  | { kind: 'external'; at: number }
  | { kind: 'error'; message: string }

const serializeComments = (c: Record<string, string>): string => {
  const kept = Object.fromEntries(Object.entries(c).filter(([, v]) => v.trim()))
  return JSON.stringify(kept, null, 2) + '\n'
}

function parseComments(text: string | null): Record<string, string> {
  if (!text) return {}
  try {
    const data = JSON.parse(text)
    return data && typeof data === 'object' ? (data as Record<string, string>) : {}
  } catch {
    return {}
  }
}

// 工作区同步：启动时读入，本地改动去抖写回，外部改动读入并标出改动的节点
export function useWorkspaceSync(): { status: SyncStatus; dir: string | null } {
  const api = window.electronAPI?.workspace
  const { episode, script, comments } = useWorkbench()
  const dispatch = useWorkbenchDispatch()
  const [status, setStatus] = useState<SyncStatus>(api ? { kind: 'loading' } : { kind: 'memory' })
  const [dir, setDir] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  const synced = useRef({ episode: '', script: '', comments: '' })
  const blocked = useRef(false)

  useEffect(() => {
    if (!api) return
    let alive = true
    void api.info().then((i) => alive && setDir(`${i.dir}/${EPISODE_ID}`))
    void api.load(EPISODE_ID).then((files) => {
      if (!alive) return
      if (files.episode === null) {
        setReady(true)
        return
      }
      const { episode: ep, error } = parseEpisode(files.episode)
      if (!ep) {
        blocked.current = true
        setStatus({ kind: 'error', message: `episode.json 格式不对，已暂停保存：${error}` })
        return
      }
      const loaded = { episode: ep, script: files.script ?? '', comments: parseComments(files.comments) }
      synced.current = {
        episode: serializeEpisode(loaded.episode),
        script: loaded.script,
        comments: serializeComments(loaded.comments)
      }
      dispatch({ type: 'load', ...loaded })
      setStatus({ kind: 'saved', at: Date.now() })
      setReady(true)
    })

    const off = api.onExternal((id, part, text, quiet) => {
      if (id !== EPISODE_ID) return
      if (part === 'episode') {
        const { episode: ep, error } = parseEpisode(text)
        if (!ep) {
          blocked.current = true
          setStatus({ kind: 'error', message: `外部改动的 episode.json 格式不对，已暂停保存：${error}` })
          return
        }
        blocked.current = false
        synced.current.episode = serializeEpisode(ep)
        dispatch({ type: 'external/episode', episode: ep, quiet })
      } else if (part === 'script') {
        synced.current.script = text
        dispatch({ type: 'external/script', script: text })
      } else {
        const c = parseComments(text)
        synced.current.comments = serializeComments(c)
        dispatch({ type: 'external/comments', comments: c })
      }
      setStatus({ kind: 'external', at: Date.now() })
    })
    return () => {
      alive = false
      off()
    }
  }, [api, dispatch])

  useEffect(() => {
    if (!api || !ready || blocked.current) return
    const next = { episode: serializeEpisode(episode), script, comments: serializeComments(comments) }
    const parts = (['episode', 'script', 'comments'] as const).filter((p) => next[p] !== synced.current[p])
    if (parts.length === 0) return
    setStatus({ kind: 'saving' })
    const t = setTimeout(() => {
      Promise.all(parts.map((p) => api.save(EPISODE_ID, p, next[p])))
        .then(() => {
          for (const p of parts) synced.current[p] = next[p]
          setStatus({ kind: 'saved', at: Date.now() })
        })
        .catch((e: Error) => setStatus({ kind: 'error', message: `保存失败：${e.message}` }))
    }, SAVE_DELAY)
    return () => clearTimeout(t)
  }, [api, ready, episode, script, comments])

  return { status, dir }
}
