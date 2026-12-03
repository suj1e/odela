import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import { getPixiBackgroundHost } from '@/features/chat/effects/pixi-host'
import { useAccentColor } from '@/features/settings/useAccentColor'
import { createOceanScene, type OceanScene } from './effects/ocean-scene'

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = (): void => setReduced(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return reduced
}

export function OnboardingOcean(): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const { resolvedTheme } = useTheme()
  const accent = useAccentColor()
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const parent = container.parentElement
    const host = getPixiBackgroundHost()
    let cancelled = false
    let scene: OceanScene | null = null

    const onPointerDown = (event: PointerEvent): void => {
      if (!scene || event.button !== 0) return
      const target = event.target
      if (
        target instanceof Element &&
        target.closest(
          'button,a,input,textarea,select,[role="button"],[data-onboarding-content]'
        )
      ) {
        return
      }
      const rect = container.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return
      scene.throwStone(x, y)
    }

    void host
      .mount(
        container,
        (_app, pixi) =>
          createOceanScene(_app, pixi, {
            dark: resolvedTheme === 'dark',
            reducedMotion,
            accent
          }),
        { maxFPS: reducedMotion ? 2 : 30 }
      )
      .then((next) => {
        if (cancelled || !next) return
        scene = next
        parent?.addEventListener('pointerdown', onPointerDown, true)
      })
      .catch(() => {
        if (!cancelled) host.release()
      })

    return () => {
      cancelled = true
      scene = null
      parent?.removeEventListener('pointerdown', onPointerDown, true)
      host.release()
    }
  }, [accent, reducedMotion, resolvedTheme])

  return (
    <div
      ref={containerRef}
      className="onboarding-ocean"
      aria-hidden="true"
      data-onboarding-ocean
    />
  )
}
