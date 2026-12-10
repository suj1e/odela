import { useEffect, useRef } from 'react'
import type { WorkspaceSnapshot } from '@shared/protocol'

/**
 * Reconcile a visible session when the window regains focus. Core switches the
 * resident Pi process to the native file before returning the snapshot, so the
 * next turn and the transcript both see terminal-side edits.
 */
export function useSessionRefresh(
  sessionId: string,
  snapshot: WorkspaceSnapshot | null,
  onSnapshot: ((next: WorkspaceSnapshot) => void) | undefined,
  applySnapshot: (next: WorkspaceSnapshot) => void
): void {
  const snapshotSeq = useRef(-1)
  const activeTurn = useRef(false)
  const callback = useRef(onSnapshot)
  const apply = useRef(applySnapshot)

  useEffect(() => {
    snapshotSeq.current = snapshot?.seq ?? -1
    activeTurn.current = Boolean(snapshot?.activeTurnId)
  }, [snapshot?.seq, snapshot?.activeTurnId])

  useEffect(() => {
    callback.current = onSnapshot
    apply.current = applySnapshot
  }, [onSnapshot, applySnapshot])

  useEffect(() => {
    let cancelled = false
    let refreshing = false
    const refresh = (): void => {
      if (
        cancelled ||
        refreshing ||
        document.visibilityState !== 'visible' ||
        activeTurn.current
      ) {
        return
      }
      refreshing = true
      void window.odela.core
        .refreshSession(sessionId)
        .then((next) => {
          if (cancelled || next.seq < snapshotSeq.current) return
          callback.current?.(next)
          apply.current(next)
        })
        .catch(() => {
          // Focus refresh is opportunistic; normal loading owns errors.
        })
        .finally(() => {
          refreshing = false
        })
    }
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [sessionId])
}
