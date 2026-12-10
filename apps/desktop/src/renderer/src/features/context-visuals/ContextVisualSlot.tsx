import { forwardRef, lazy, Suspense, type LazyExoticComponent } from 'react'
import type { ContextVisualId } from '@shared/settings'
import { ContextVisualBoundary } from './ContextVisualBoundary'
import { ContextVisualFallback } from './ContextVisualFallback'
import { getContextVisual } from './registry'
import type { ContextVisualComponent, ContextVisualHandle, ContextVisualProps } from './types'
import './context-visuals.css'

const visualCache = new Map<string, LazyExoticComponent<ContextVisualComponent>>()

function lazyVisual(id: string, load: () => Promise<{ default: ContextVisualComponent }>) {
  let visual = visualCache.get(id)
  if (!visual) {
    visual = lazy(load)
    visualCache.set(id, visual)
  }
  return visual
}

export const ContextVisualSlot = forwardRef<
  ContextVisualHandle,
  ContextVisualProps & { id?: ContextVisualId }
>(function ContextVisualSlot({ id, percent, used, limit, model, thinking }, ref): React.JSX.Element | null {
  const definition = getContextVisual(id)
  if (!definition) return null

  const Visual = lazyVisual(definition.id, definition.load)
  const fallback = <ContextVisualFallback percent={percent} />

  return (
    <div className="context-visual-slot" aria-hidden="true">
      <ContextVisualBoundary key={definition.id} fallback={fallback}>
        <Suspense fallback={fallback}>
          <Visual
            ref={ref}
            percent={percent}
            used={used}
            limit={limit}
            model={model}
            thinking={thinking}
          />
        </Suspense>
      </ContextVisualBoundary>
    </div>
  )
})
