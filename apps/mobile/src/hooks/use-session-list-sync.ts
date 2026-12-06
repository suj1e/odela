import { useEffect } from 'react'
import type { QueryClient } from '@tanstack/react-query'

import { usePairStore } from '../store/pair-store'
import { subscribeWorkspaceEvents } from '../workspace/event-socket'

const INVALIDATE_TYPES: Record<string, true> = {
  'session.updated': true,
  'session.deleted': true,
  'session.settled': true,
}

/**
 * Keeps the session list in sync through the same shared WebSocket used by
 * open sessions. The slow poll in the list hook remains the final fallback.
 */
export const useSessionListSync = (queryClient: QueryClient): void => {
  const pair = usePairStore((state) => state.pair)

  useEffect(() => {
    if (!pair) return
    let stopped = false
    let invalidateTimer: ReturnType<typeof setTimeout> | undefined

    const invalidate = () => {
      clearTimeout(invalidateTimer)
      invalidateTimer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['sessions'] })
      }, 250)
    }

    const unsubscribe = subscribeWorkspaceEvents(pair, {
      onStatus: (status) => {
        if (!stopped && status === 'open') invalidate()
      },
      onEvent: (event) => {
        if (!stopped && INVALIDATE_TYPES[event.type]) invalidate()
      },
    })

    return () => {
      stopped = true
      clearTimeout(invalidateTimer)
      unsubscribe()
    }
  }, [pair, queryClient])
}
