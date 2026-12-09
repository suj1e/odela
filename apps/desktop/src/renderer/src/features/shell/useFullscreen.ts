import { useEffect, useState } from 'react'

/**
 * Tracks native window fullscreen. macOS hides the traffic lights and
 * Windows/Linux hide caption buttons there, so headers must drop the native
 * control safe area instead of leaving a gap.
 */
export function useFullscreen(): boolean {
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    let active = true
    let changed = false
    const off = window.odela.app.onFullscreenChange((value) => {
      changed = true
      setFullscreen(value)
    })
    void window.odela.app.isFullscreen().then((value) => {
      // A live event is newer than the initial read.
      if (active && !changed) setFullscreen(value)
    })
    return () => {
      active = false
      off()
    }
  }, [])

  return fullscreen
}
