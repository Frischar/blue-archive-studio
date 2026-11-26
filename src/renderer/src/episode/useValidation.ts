import { useMemo } from 'react'
import { validateEpisode, type Severity, type ValidateResult } from '../../../shared/validate'
import { getManifest } from '../assets/manifest'
import { useWorkbench } from './store'

export function useValidation(): ValidateResult {
  const { episode } = useWorkbench()
  return useMemo(() => validateEpisode(episode, getManifest()), [episode])
}

export function useNodeSeverity(): Map<string, Severity> {
  const { issues } = useValidation()
  return useMemo(() => {
    const m = new Map<string, Severity>()
    for (const i of issues) {
      if (!i.nodeId) continue
      if (i.severity === 'error' || !m.has(i.nodeId)) m.set(i.nodeId, i.severity)
    }
    return m
  }, [issues])
}

export const SEVERITY_COLOR: Record<Severity, string> = { error: 'var(--cds-fill-danger)', warning: '#e0a43a' }
