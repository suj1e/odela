import { describe, expect, it } from 'vitest'
import { CONTEXT_VISUAL_IDS } from '../../../../shared/settings'
import { CONTEXT_VISUALS, getContextVisual, isContextVisualId } from './registry'

describe('context visual registry', () => {
  it('keeps ids unique and registered in the settings schema', () => {
    const ids = CONTEXT_VISUALS.map((visual) => visual.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every((id) => CONTEXT_VISUAL_IDS.includes(id))).toBe(true)
  })

  it('exposes layout metadata and a lazy loader for each visual', () => {
    for (const visual of CONTEXT_VISUALS) {
      expect(visual.dialogWidth).toBeGreaterThan(560)
      expect(visual.slotWidth).toBeGreaterThan(0)
      expect(visual.labelKey).toMatch(/^settings\./)
      expect(typeof visual.load).toBe('function')
    }
  })

  it('resolves none and unknown ids without pretending a visual exists', () => {
    expect(getContextVisual('glass-orb')?.id).toBe('glass-orb')
    expect(getContextVisual('none')).toBeUndefined()
    expect(getContextVisual('removed-visual')).toBeUndefined()
    expect(isContextVisualId('glass-orb')).toBe(true)
    expect(isContextVisualId('none')).toBe(true)
    expect(isContextVisualId('removed-visual')).toBe(false)
  })
})
