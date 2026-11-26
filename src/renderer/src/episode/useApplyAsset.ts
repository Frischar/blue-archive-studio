import { useCallback } from 'react'
import { stageAt } from '../stage/stageState'
import { usePlayOrder, useWorkbench, useWorkbenchDispatch } from './store'
import { parseEnter, type StoryNode } from './types'
import { castName } from './cast'
import { bgmName, bgName, emoticonName } from '../assets/labels'

export type AssetKind = 'background' | 'character' | 'bgm' | 'emoticon'
export interface AssetRef {
  kind: AssetKind
  id: string
}

export const ASSET_MIME = 'application/x-ba-asset'

export function readAssetDrag(e: React.DragEvent): AssetRef | null {
  try {
    const raw = e.dataTransfer.getData(ASSET_MIME)
    return raw ? (JSON.parse(raw) as AssetRef) : null
  } catch {
    return null
  }
}

// 把素材用到当前节点（点击、拖到节点或舞台都走这里），只改不新建：
//   背景 → 画面节点换背景；台词换前面最近的画面节点
//   BGM  → 音乐节点换曲；其他换前面最近的音乐节点
//   角色 → 台词换说话人（不在台上自动登场）；给了 slot 就站到该位置，已有别人在说时只上台
//   气泡 → 说话人冒这个气泡
export function useApplyAsset(): (asset: AssetRef, opts?: { target?: string | null; slot?: number }) => string {
  const { episode, selectedNodeId } = useWorkbench()
  const { ordered } = usePlayOrder()
  const dispatch = useWorkbenchDispatch()

  return useCallback(
    (asset, opts = {}) => {
      const targetId = opts.target === undefined ? selectedNodeId : opts.target
      const target = episode.nodes.find((n) => n.id === targetId)
      if (!target) return '先在左边列表里选中一个节点'
      const update = (n: StoryNode, patch: Partial<StoryNode>): void => dispatch({ type: 'node/update', nodeId: n.id, patch })
      const at = ordered.findIndex((n) => n.id === target.id)
      const lastOf = <T extends StoryNode['type']>(type: T): Extract<StoryNode, { type: T }> | undefined =>
        [...ordered.slice(0, at + 1)].reverse().find((n) => n.type === type) as Extract<StoryNode, { type: T }> | undefined

      switch (asset.kind) {
        case 'background': {
          const view = target.type === 'view' ? target : lastOf('view')
          if (!view) return '这一句前面还没有画面节点，先点「画面」加一个'
          update(view, { bg: asset.id })
          return view === target ? `背景换成 ${bgName(asset.id)}` : `这一幕的背景换成 ${bgName(asset.id)}`
        }
        case 'bgm': {
          const music = target.type === 'music' ? target : lastOf('music')
          if (!music) return '这一句前面还没有音乐节点，先点「音乐」加一个'
          update(music, { bgm: asset.id })
          return `BGM 换成 ${bgmName(asset.id)}`
        }
        case 'character': {
          if (target.type !== 'message') return '角色要用在台词上：先选中一句台词'
          const before = at > 0 ? stageAt(ordered, ordered[at - 1].id) : null
          const slots = before?.slots ?? new Map<number, string>()
          const onStage = [...slots.values()].includes(asset.id)
          const free = [3, 2, 4, 1, 5].find((s) => !slots.has(s)) ?? 3
          const slot = opts.slot ?? (onStage ? null : free)
          const rest = (target.enter ?? []).filter((e) => !e.startsWith(`${asset.id}@`) && !(slot && parseEnter(e)?.slot === slot))
          const enter = slot ? [...rest, `${asset.id}@${slot}`] : rest
          const name = castName(asset.id)
          if (opts.slot && target.speaker && target.speaker !== asset.id) {
            update(target, { enter })
            return `${name} 上台，站 ${slot} 号位`
          }
          update(target, { speaker: asset.id, expression: null, enter })
          return slot ? `${name} 说这句，站 ${slot} 号位` : `${name} 说这句`
        }
        case 'emoticon':
          if (target.type === 'message' && target.speaker) {
            update(target, { emoticon: asset.id })
            return `${castName(target.speaker)} 冒「${emoticonName(asset.id)}」气泡`
          }
          return '气泡要用在有说话人的台词上'
      }
    },
    [episode, ordered, selectedNodeId, dispatch]
  )
}
