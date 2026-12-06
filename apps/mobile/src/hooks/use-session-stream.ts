import { useEffect } from 'react'

import { cacheSnapshot, readCachedSnapshot } from '../db/mobile-db'
import { usePairStore } from '../store/pair-store'
import { useChatStore } from '../store/chat-store'
import { WorkspaceClient, errorMessage } from '../workspace/client'
import { subscribeWorkspaceEvents } from '../workspace/event-socket'

/**
 * Loads the cached transcript first, then joins the shared workspace event
 * socket and refreshes the authoritative snapshot on every reconnect.
 */
export const useSessionStream = (sessionId: string | null): void => {
  const pair = usePairStore((state) => state.pair)

  useEffect(() => {
    if (!pair || !sessionId) return
    const client = new WorkspaceClient(pair)
    let stopped = false

    void readCachedSnapshot(sessionId).then((snapshot) => {
      if (!stopped && snapshot) useChatStore.getState().hydrateSnapshot(snapshot)
    })

    const refreshSnapshot = () => {
      client
        .getSession(sessionId)
        .then(({ snapshot }) => {
          if (stopped) return
          useChatStore.getState().hydrateSnapshot(snapshot)
          void cacheSnapshot(snapshot).catch(() => undefined)
        })
        .catch((error: unknown) => {
          if (!stopped) useChatStore.getState().setStreamError(errorMessage(error))
        })
    }

    const unsubscribe = subscribeWorkspaceEvents(pair, {
      onStatus: (status) => {
        if (stopped) return
        useChatStore.getState().setConnection(status)
        if (status === 'open') {
          useChatStore.getState().setStreamError(null)
          refreshSnapshot()
        }
      },
      onEvent: (event) => {
        if (stopped) return
        const eventSessionId = (event as { sessionId?: string }).sessionId
        if (eventSessionId !== sessionId) return
        useChatStore.getState().applyEvent(event)
      },
    })

    return () => {
      stopped = true
      unsubscribe()
      useChatStore.getState().setConnection('idle')
    }
  }, [pair, sessionId])
}
