import type { ContextVisualId } from '../../../../shared/settings'
import type { ContextVisualDefinition } from './types'

/**
 * The only place that knows which context decorations exist.
 * Add a decoration by adding an id in shared settings and one entry here;
 * settings UI and Context Dialog read this metadata and never import a scene.
 */
export const CONTEXT_VISUALS: ContextVisualDefinition[] = [
  {
    id: 'glass-orb',
    labelKey: 'settings.appearance.contextVisual.glassOrb',
    dialogWidth: 720,
    slotWidth: 280,
    load: () => import('./glass-orb/GlassOrbVisual')
  }
]

export const CONTEXT_VISUAL_NONE = 'none' satisfies ContextVisualId

export function getContextVisual(
  id: ContextVisualId | string | undefined
): ContextVisualDefinition | undefined {
  return CONTEXT_VISUALS.find((visual) => visual.id === id)
}

export function isContextVisualId(value: unknown): value is ContextVisualId {
  return typeof value === 'string' && (value === CONTEXT_VISUAL_NONE || Boolean(getContextVisual(value)))
}
