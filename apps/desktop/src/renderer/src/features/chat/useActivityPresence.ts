import { useEffect, useState } from 'react'

export type ActivityPresence = 'hidden' | 'shown' | 'leaving'

const ENTER_DELAY_MS = 350
const EXIT_MS = 140

/**
 * Holds the activity line back until the wait is real, then keeps it mounted
 * for the fade-out. Short tool handoffs never flash a status line.
 */
export function useActivityPresence(active: boolean): ActivityPresence {
  const [phase, setPhase] = useState<ActivityPresence>('hidden')

  useEffect(() => {
    if (active) {
      if (phase === 'shown') return
      const timer = window.setTimeout(() => setPhase('shown'), ENTER_DELAY_MS)
      return () => window.clearTimeout(timer)
    }
    if (phase === 'hidden') return
    setPhase('leaving')
    const timer = window.setTimeout(() => setPhase('hidden'), EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [active, phase])

  return phase
}
