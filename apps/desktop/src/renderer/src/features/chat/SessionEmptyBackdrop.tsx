import { useEffect, useRef } from 'react'
import { useTheme } from 'next-themes'
import { getPixiBackgroundHost } from './effects/pixi-host'
import { createSessionEmptyScene } from './effects/session-empty-scene'

export function SessionEmptyBackdrop(): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const { resolvedTheme } = useTheme()

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const reducedMotion =
      document.documentElement.dataset.reduceMotion === 'true' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const host = getPixiBackgroundHost()
    const parent = container.parentElement
    let cancelled = false
    let pulse: ((x: number, y: number) => void) | null = null

    const onPointerDown = (event: PointerEvent): void => {
      if (!pulse || event.button !== 0) return
      const target = event.target
      if (target instanceof Element && target.closest('button,a,input,textarea,select,[contenteditable="true"]')) {
        return
      }
      const rect = container.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return
      pulse(x, y)
    }

    void host
      .mount(
        container,
        (_app, pixi) =>
          createSessionEmptyScene(_app, pixi, {
            dark: resolvedTheme === 'dark',
            reducedMotion
          }),
        { maxFPS: reducedMotion ? 2 : 30 }
      )
      .then((scene) => {
        if (cancelled || !scene) {
          host.release()
          return
        }
        pulse = (x, y) => scene.pulse(x, y)
        parent?.addEventListener('pointerdown', onPointerDown, true)
      })
      .catch(() => {
        host.release()
      })

    return () => {
      cancelled = true
      pulse = null
      parent?.removeEventListener('pointerdown', onPointerDown, true)
      host.release()
    }
  }, [resolvedTheme])

  return <div ref={containerRef} className="session-empty-backdrop" aria-hidden="true" />
}
