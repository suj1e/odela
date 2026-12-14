import { useEffect, useState } from 'react'
import type { ChatActivityPhase } from './activity-phase'

export type ActivityPresence = 'hidden' | 'shown' | 'leaving'

const ENTER_DELAY_MS = 350
const EXIT_MS = 140

/**
 * Holds the activity line back until the wait is real, then keeps it mounted
 * for the fade-out. `placement` remembers the last phase so the line fades in
 * the place it was shown instead of jumping between the message body and the
 * stream end.
 */
export function useActivityPresence(phase: ChatActivityPhase | null): {
  presence: ActivityPresence
  placement: ChatActivityPhase | null
} {
  const [presence, setPresence] = useState<ActivityPresence>('hidden')
  const [placement, setPlacement] = useState<ChatActivityPhase | null>(phase)

  useEffect(() => {
    if (phase) {
      setPlacement(phase)
      if (presence === 'shown') return
      const timer = window.setTimeout(() => setPresence('shown'), ENTER_DELAY_MS)
      return () => window.clearTimeout(timer)
    }
    if (presence === 'hidden') return
    setPresence('leaving')
    const timer = window.setTimeout(() => setPresence('hidden'), EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [phase, presence])

  return { presence, placement }
}
