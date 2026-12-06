import { useCallback, useEffect, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { SessionSummary } from '@shared/ipc'

interface SessionEventState {
  sessions: SessionSummary[]
  setSessions: Dispatch<SetStateAction<SessionSummary[]>>
  setActiveSession: Dispatch<SetStateAction<SessionSummary | null>>
}

// Acknowledges a finished result after an explicit user selection. A failed
// acknowledgement keeps the done/error row visible.
export function acknowledgeSeen(
  session: SessionSummary,
  setSessions: Dispatch<SetStateAction<SessionSummary[]>>,
  setActiveSession: Dispatch<SetStateAction<SessionSummary | null>>
): void {
  if (session.status !== 'done' && session.status !== 'error') return
  void window.odela.core
    .markSeen(session.id, session.completionSeq)
    .then(() => {
      setSessions((current) =>
        current.map((item) =>
          item.id === session.id ? { ...item, status: 'idle', error: undefined } : item
        )
      )
      setActiveSession((current) =>
        current?.id === session.id ? { ...current, status: 'idle', error: undefined } : current
      )
    })
    .catch(() => {
      // Keep the finished result visible when acknowledgement fails.
    })
}

// Applies session events to the sidebar and resyncs from core for transitions
// where an event alone does not carry the authoritative status. Seen is never
// sent here: done/error stay visible until the user explicitly selects a row.
export function useSessionEvents({
  sessions,
  setSessions,
  setActiveSession
}: SessionEventState): void {
  const sessionsRef = useRef(sessions)
  useEffect(() => {
    sessionsRef.current = sessions
  }, [sessions])

  const syncSessionStates = useCallback(async (): Promise<void> => {
    try {
      const next = await window.odela.core.listSessions()
      const byId = new Map(next.map((session) => [session.id, session]))
      setSessions((current) => {
        const known = new Set(current.map((session) => session.id))
        const merged = current.map((session) => byId.get(session.id) ?? session)
        for (const session of next) {
          if (!known.has(session.id)) merged.push(session)
        }
        return merged
      })
      setActiveSession((current) => {
        if (!current) return current
        return byId.get(current.id) ?? current
      })
    } catch {
      // Keep the last known state; the next event or reconnect will resync.
    }
  }, [setActiveSession, setSessions])

  useEffect(() => {
    const off = window.odela.core.onEvent((event) => {
      if (event.type === 'session.deleted') {
        setSessions((current) => current.filter((session) => session.id !== event.sessionId))
        setActiveSession((current) => (current?.id === event.sessionId ? null : current))
        return
      }

      const patch: Partial<SessionSummary> = {}
      if (event.type === 'turn.started') {
        patch.status = 'working'
        patch.error = undefined
      } else if (event.type === 'turn.settled' && event.status === 'failed') {
        patch.status = 'error'
      } else if (event.type === 'ui.requested') {
        patch.status = 'blocked'
      }
      if (event.type === 'session.updated') {
        if (event.status) {
          patch.status = event.status
          if (event.status !== 'blocked') patch.blocked = undefined
          if (event.status !== 'error') patch.error = undefined
        }
        if (event.completionSeq !== undefined) patch.completionSeq = event.completionSeq
        if (event.seenSeq !== undefined) patch.seenSeq = event.seenSeq
        if (event.error !== undefined) patch.error = event.error
        if (event.title) patch.title = event.title
        if (event.model) patch.model = event.model
      }
      // A remote client can create a session this window has never listed.
      // session.updated is the first event it sees, so pull the full record.
      const isNewSession =
        event.type === 'session.updated' &&
        !sessionsRef.current.some((session) => session.id === event.sessionId)
      // ui.resolved may leave another request pending, and command completion
      // must not overwrite done/error, so those transitions resync from core.
      const resync =
        isNewSession ||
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
}
