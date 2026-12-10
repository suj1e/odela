import { describe, expect, it } from 'vitest'
import type { ModelPickerRow } from '@shared/chat'
import { matchesQuery, shortCodes } from './slots'

function row(index: number, provider = 'magpie'): ModelPickerRow {
  return { provider, id: `model-${index}`, name: `Model ${index}` }
}

describe('model picker slots', () => {
  it('builds unique short codes even when model names collide', () => {
    const rows = [row(1), row(2), row(3)]
    const codes = shortCodes(rows)
    expect(new Set(codes.values()).size).toBe(3)
    expect(codes.get('magpie/model-1')).toMatch(/^M/)
  })

  it('matches name, id, provider, and role without case sensitivity', () => {
    const value = { ...row(1), role: 'Fast routing' }
    expect(matchesQuery(value, 'MODEL-1')).toBe(true)
    expect(matchesQuery(value, 'magpie')).toBe(true)
    expect(matchesQuery(value, 'fast')).toBe(true)
    expect(matchesQuery(value, 'missing')).toBe(false)
    expect(matchesQuery(value, '  ')).toBe(true)
  })
})
