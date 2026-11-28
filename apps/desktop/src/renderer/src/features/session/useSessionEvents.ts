import { useCallback, useEffect } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { SessionSummary } from '@shared/ipc'

interface SessionEventState {
  activeSession: SessionSummary | null
  setSessions: Dispatch<SetStateAction<SessionSummary[]>>
  setActiveSession: Dispatch<SetStateAction<SessionSummary | null>>
}

// Applies session events to the sidebar and resyncs from core for transitions
// where an event alone does not carry the authoritative status.
export function useSessionEvents({
  activeSession,
  setSessions,
  setActiveSession
}: SessionEventState): void {
  const syncSessionStates = useCallback(async (): Promise<void> => {
    try {
      const next = await window.odela.core.listSessions()
      const byId = new Map(next.map((session) => [session.id, session]))
      setSessions((current) =>
        current.map((session) => {
          const updated = byId.get(session.id)
          return updated ? { ...session, ...updated } : session
        })
      )
      setActiveSession((current) => {
        if (!current) return current
        const updated = byId.get(current.id)
        return updated ? { ...current, ...updated } : current
      })
    } catch {
      // Keep the last known state; the next event or reconnect will resync.
    }
  }, [setActiveSession, setSessions])

  useEffect(() => {
    const off = window.odela.core.onEvent((event) => {
      const patch: Partial<SessionSummary> = {}
      if (event.type === 'turn.started') patch.status = 'working'
      else if (event.type === 'turn.settled' && event.status === 'failed') patch.status = 'error'
      else if (event.type === 'ui.requested') patch.status = 'blocked'
      else if (event.type === 'ui.resolved') patch.status = 'working'
      if (event.type === 'session.updated') {
        if (event.status) {
          patch.status = event.status
          patch.blocked = event.blocked
        }
        if (event.title) patch.title = event.title
        if (event.model) patch.model = event.model
      }
      const resync =
        event.type === 'session.settled' ||
        event.type === 'command.completed' ||
        event.type === 'ui.requested' ||
        event.type === 'ui.resolved' ||
        (event.type === 'turn.settled' && event.status === 'failed')
      if (Object.keys(patch).length === 0 && !resync) return
      if (Object.keys(patch).length > 0) {
        setSessions((current) =>
          current.map((session) =>
            session.id === event.sessionId ? { ...session, ...patch } : session
          )
        )
        setActiveSession((current) =>
          current?.id === event.sessionId ? { ...current, ...patch } : current
        )
      }
      if (resync) void syncSessionStates()
    })
    return off
  }, [setActiveSession, setSessions, syncSessionStates])

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'done') return
    let cancelled = false
    void window.odela.core
      .markSeen(activeSession.id)
      .then(() => {
        if (cancelled) return
        setSessions((current) =>
          current.map((session) =>
            session.id === activeSession.id ? { ...session, status: 'idle' } : session
          )
        )
        setActiveSession((current) =>
          current?.id === activeSession.id ? { ...current, status: 'idle' } : current
        )
      })
      .catch(() => {
        // A failed acknowledgement must not hide the completed result.
      })
    return () => {
      cancelled = true
    }
  }, [activeSession, setActiveSession, setSessions])
}
