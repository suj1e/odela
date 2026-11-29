import { useEffect, useState } from 'react'
import type { WorkspaceSessionEntry } from '@shared/protocol'

/** Read persisted compaction entries so the marker survives session reopen. */
export function useCompactionEntries(sessionId: string): WorkspaceSessionEntry[] {
  const [entries, setEntries] = useState<WorkspaceSessionEntry[]>([])

  useEffect(() => {
    let active = true
    void window.odela.core
      .tree(sessionId)
      .then((tree) => {
        if (active) {
          setEntries(tree.entries.filter((entry) => entry.kind === 'compaction' && entry.compaction))
        }
      })
      .catch(() => {
        if (active) setEntries([])
      })
    return () => {
      active = false
    }
  }, [sessionId])

  return entries
}
