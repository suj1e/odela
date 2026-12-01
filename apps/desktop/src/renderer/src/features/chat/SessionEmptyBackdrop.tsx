import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useTheme } from 'next-themes'
import { getPixiBackgroundHost } from './effects/pixi-host'
import type { EmptySessionEffect } from '../settings/settings'
import { useAccentColor } from '../settings/useAccentColor'
import { createSessionEmptyScene } from './effects/session-empty-scene'


function subscribeToEmptySessionEffect(callback: () => void): () => void {
  const observer = new MutationObserver(callback)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-empty-session-effect']
  })
  return () => observer.disconnect()
}

function readEmptySessionEffect(): EmptySessionEffect {
  const value = document.documentElement.dataset.emptySessionEffect
  return value === 'ripple' || value === 'none' ? value : 'skip'
}

export function SessionEmptyBackdrop(): React.JSX.Element | null {
  const containerRef = useRef<HTMLDivElement>(null)
  const { resolvedTheme } = useTheme()
  const accent = useAccentColor()
  const effect = useSyncExternalStore(
    subscribeToEmptySessionEffect,
    readEmptySessionEffect,
    () => 'skip'
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const reducedMotion =
      document.documentElement.dataset.reduceMotion === 'true' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const host = getPixiBackgroundHost()
    const parent = container.parentElement
    let cancelled = false
    let trigger: ((x: number, y: number) => void) | null = null

    const onPointerDown = (event: PointerEvent): void => {
      if (!trigger || event.button !== 0) return
      const target = event.target
      if (target instanceof Element && target.closest('button,a,input,textarea,select,[contenteditable="true"]')) {
        return
      }
      const rect = container.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return
      trigger(x, y)
    }

    void host
      .mount(
        container,
        (_app, pixi) =>
          createSessionEmptyScene(_app, pixi, {
            dark: resolvedTheme === 'dark',
            reducedMotion,
            accent
          }),
        { maxFPS: reducedMotion ? 2 : 30 }
      )
      .then((scene) => {
        if (cancelled || !scene) {
          host.release()
          return
        }
        trigger = effect === 'skip' ? scene.throwStone : scene.pulse
        parent?.addEventListener('pointerdown', onPointerDown, true)
      })
      .catch(() => {
        host.release()
      })

    return () => {
      cancelled = true
      trigger = null
      parent?.removeEventListener('pointerdown', onPointerDown, true)
      host.release()
    }
  }, [resolvedTheme, effect, accent])

  if (effect === 'none') return null
  return <div ref={containerRef} className="session-empty-backdrop" aria-hidden="true" />
}
