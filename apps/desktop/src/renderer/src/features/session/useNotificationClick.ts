import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import type { SessionSummary } from '@shared/ipc'

export function useNotificationClick(
  sessions: SessionSummary[],
  selectSession: (session: SessionSummary) => void,
  setSessions: Dispatch<SetStateAction<SessionSummary[]>>
): void {
  const sessionsRef = useRef(sessions)

  useEffect(() => {
    sessionsRef.current = sessions
  }, [sessions])

  useEffect(() => {
    const off = window.odela.app.onNotificationClick(({ sessionId }) => {
      const current = sessionsRef.current.find((session) => session.id === sessionId)
      if (current) {
        selectSession(current)
        return
      }
      void window.odela.core.listSessions().then((next) => {
        setSessions(next)
        const target = next.find((session) => session.id === sessionId)
        if (target) selectSession(target)
      })
    })
    return off
  }, [selectSession, setSessions])
}
