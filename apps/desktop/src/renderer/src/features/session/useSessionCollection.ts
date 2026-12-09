import { useCallback, useEffect, useState } from 'react'
import type { AppStatus, SessionSummary } from '@shared/ipc'
import { acknowledgeSeen, useSessionEvents } from './useSessionEvents'

export function useSessionCollection(status: AppStatus['core']): {
  sessions: SessionSummary[]
  setSessions: React.Dispatch<React.SetStateAction<SessionSummary[]>>
  activeSession: SessionSummary | null
  setActiveSession: React.Dispatch<React.SetStateAction<SessionSummary | null>>
  sessionRevision: number
  refreshSessions: () => Promise<void>
  selectSession: (session: SessionSummary) => void
} {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null)
  const [sessionRevision, setSessionRevision] = useState(0)

  useSessionEvents({ sessions, setSessions, setActiveSession })

  const refreshSessions = useCallback(async (): Promise<void> => {
    const next = await window.odela.core.listSessions()
    setSessions(next)
    setActiveSession((current) =>
      current ? (next.find((session) => session.id === current.id) ?? current) : current
    )
    setSessionRevision((value) => value + 1)
  }, [])

  // Explicitly selecting a session is the only place that acknowledges its
  // finished result. Startup auto-select and snapshot loads never send seen.
  const selectSession = useCallback((session: SessionSummary): void => {
    setActiveSession(session)
    acknowledgeSeen(session, setSessions, setActiveSession)
  }, [])

  useEffect(() => {
    if (status !== 'connected') return
    let cancelled = false
    void window.odela.core
      .listSessions()
      .then((next) => {
        if (cancelled) return
        setSessions(next)
        setActiveSession((current) => {
          if (current) return current
          let best: SessionSummary | null = null
          for (const session of next) {
            if (!best || session.lastSeq > best.lastSeq) best = session
          }
          return best ?? next.at(-1) ?? null
        })
      })
      .catch((error: unknown) => {
        console.error('list sessions failed', error)
      })
    return () => {
      cancelled = true
    }
  }, [status])

  return {
    sessions,
    setSessions,
    activeSession,
    setActiveSession,
    sessionRevision,
    refreshSessions,
    selectSession
  }
}
