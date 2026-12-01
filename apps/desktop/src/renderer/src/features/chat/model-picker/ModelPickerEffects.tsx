import { useEffect, useRef, type RefObject } from 'react'
import { useAccentColor } from '../../settings/useAccentColor'
import { getPixiEffectsHost } from '../effects/pixi-host'
import { createModelPickerScene } from './effects-scene'

export interface ModelPickerEffectsHandle {
  pointer: (clientX: number, clientY: number, color: number) => void
  clearPointer: () => void
  select: (clientX: number, clientY: number, color: number) => void
}

export function ModelPickerEffects({
  apiRef
}: {
  apiRef: RefObject<ModelPickerEffectsHandle | null>
}): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const accent = useAccentColor()

  useEffect(() => {
    const container = hostRef.current
    apiRef.current = null
    if (!container) return
    const reduced =
      document.documentElement.dataset.reduceMotion === 'true' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return
    let cancelled = false
    void getPixiEffectsHost()
      .mount(container, (app, pixi) => createModelPickerScene(app, pixi, { accent }))
      .then((scene) => {
        if (cancelled || !scene) return
        const local = (clientX: number, clientY: number): [number, number] => {
          const rect = container.getBoundingClientRect()
          return [clientX - rect.left, clientY - rect.top]
        }
        apiRef.current = {
          pointer(clientX, clientY, color) {
            const [x, y] = local(clientX, clientY)
            scene.pointer(x, y, color)
          },
          clearPointer() {
            scene.clearPointer()
          },
          select(clientX, clientY, color) {
            const [x, y] = local(clientX, clientY)
            scene.select(x, y, color)
          }
        }
      })
    return () => {
      cancelled = true
      apiRef.current = null
      getPixiEffectsHost().release()
    }
  }, [apiRef, accent])

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="model-picker-effects"
      data-slot="model-picker-effects"
    />
  )
}
