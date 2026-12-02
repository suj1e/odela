import { useEffect } from 'react'

import { usePairStore } from '../store/pair-store'
import { useChatStore } from '../store/chat-store'
import { WorkspaceClient, errorMessage } from '../workspace/client'
import { parseEvent, parseEventSessionId } from '../workspace/types'

/**
 * Opens the workspace event socket for one session and reconnects with
 * exponential backoff. Only frames for this session are applied; the
 * transcript itself is always refreshed from `session.get` after a reconnect.
 */
export const useSessionStream = (sessionId: string | null): void => {
  const pair = usePairStore((state) => state.pair)

  useEffect(() => {
    if (!pair || !sessionId) return
    const client = new WorkspaceClient(pair)
    const store = useChatStore.getState()

    let socket: WebSocket | null = null
    let stopped = false
    let attempt = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined

    const refreshSnapshot = () => {
      client
        .getSession(sessionId)
        .then(({ snapshot }) => {
          useChatStore.getState().hydrateSnapshot(snapshot)
        })
        .catch((error: unknown) => {
          useChatStore.getState().setStreamError(errorMessage(error))
        })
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
      useChatStore.getState().setConnection(attempt === 0 ? 'connecting' : 'reconnecting')
      try {
        const ws = new WebSocket(client.eventSocketUrl())
        socket = ws
        ws.onopen = () => {
          if (stopped) return
          attempt = 0
          useChatStore.getState().setConnection('open')
          useChatStore.getState().setStreamError(null)
          refreshSnapshot()
        }
        ws.onmessage = (message) => {
          if (stopped || typeof message.data !== 'string') return
          let raw: unknown
          try {
            raw = JSON.parse(message.data)
          } catch {
            return
          }
          if (parseEventSessionId(raw) !== sessionId) return
          const event = parseEvent(raw)
          if (!event) return
          useChatStore.getState().applyEvent(event)
        }
        ws.onerror = () => {
          // React Native reports close details through onclose.
        }
        ws.onclose = () => {
          socket = null
          if (stopped) return
          useChatStore.getState().setConnection('reconnecting')
          scheduleReconnect()
        }
      } catch (error) {
        useChatStore.getState().setStreamError(errorMessage(error))
        scheduleReconnect()
      }
    }

    connect()

    return () => {
      stopped = true
      clearTimeout(retryTimer)
      socket?.close()
      useChatStore.getState().setConnection('idle')
    }
  }, [pair, sessionId])
}
