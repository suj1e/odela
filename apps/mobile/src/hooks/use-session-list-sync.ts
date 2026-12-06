import { useEffect } from 'react'
import type { QueryClient } from '@tanstack/react-query'

import { usePairStore } from '../store/pair-store'
import { WorkspaceClient } from '../workspace/client'

const INVALIDATE_TYPES: Record<string, true> = {
  'session.updated': true,
  'session.deleted': true,
  'session.settled': true,
}

/**
 * Keeps the session list in sync with the workspace event socket. New,
 * archived and retitled sessions arrive as `session.updated`; the query then
 * refetches the authoritative list. A slow poll remains as a fallback for
 * deletes and missed frames.
 */
export const useSessionListSync = (queryClient: QueryClient): void => {
  const pair = usePairStore((state) => state.pair)

  useEffect(() => {
    if (!pair) return
    const client = new WorkspaceClient(pair)
    let socket: WebSocket | null = null
    let stopped = false
    let attempt = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let invalidateTimer: ReturnType<typeof setTimeout> | undefined

    const invalidate = () => {
      clearTimeout(invalidateTimer)
      invalidateTimer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['sessions'] })
      }, 250)
    }

    const scheduleReconnect = () => {
      if (stopped) return
      const delay = Math.min(1000 * 2 ** Math.min(attempt, 4), 15_000) + Math.random() * 500
      attempt += 1
      clearTimeout(retryTimer)
      retryTimer = setTimeout(connect, delay)
    }

    function connect() {
      if (stopped) return
      try {
        const ws = new WebSocket(client.eventSocketUrl())
        socket = ws
        ws.onopen = () => {
          if (stopped) return
          attempt = 0
          invalidate()
        }
        ws.onmessage = (message) => {
          if (stopped || typeof message.data !== 'string') return
          let raw: unknown
          try {
            raw = JSON.parse(message.data)
          } catch {
            return
          }
          if (typeof raw !== 'object' || raw === null || !('type' in raw)) return
          if (typeof raw.type !== 'string' || !INVALIDATE_TYPES[raw.type]) return
          invalidate()
        }
        ws.onclose = () => {
          socket = null
          if (stopped) return
          scheduleReconnect()
        }
      } catch {
        scheduleReconnect()
      }
    }

    connect()

    return () => {
      stopped = true
      clearTimeout(retryTimer)
      clearTimeout(invalidateTimer)
      socket?.close()
    }
  }, [pair, queryClient])
}
