import { describe, expect, it } from 'vitest'
import type { ModelPickerRow } from '@shared/chat'
import { GRID_SLOTS, buildSlotTable, matchesQuery, shortCodes, slotHash } from './slots'

function row(index: number, provider = 'magpie'): ModelPickerRow {
  return { provider, id: `model-${index}`, name: `Model ${index}` }
}

describe('model picker slots', () => {
  it('is stable regardless of input order', () => {
    const rows = [row(3), row(1), row(2)]
    const forward = buildSlotTable(rows)
    const reverse = buildSlotTable([...rows].reverse())
    expect([...forward.slotByKey.entries()].sort()).toEqual([...reverse.slotByKey.entries()].sort())
    for (const [key, slot] of forward.slotByKey) {
      expect(forward.bySlot[slot] && `${forward.bySlot[slot]?.provider}/${forward.bySlot[slot]?.id}`).toBe(key)
    }
  })

  it('gives every visible model a distinct slot and overflows past 126', () => {
    const rows = Array.from({ length: GRID_SLOTS + 12 }, (_, index) => row(index))
    const table = buildSlotTable(rows)
    const occupied = table.bySlot.filter(Boolean)
    expect(occupied).toHaveLength(GRID_SLOTS)
    expect(table.overflow).toHaveLength(12)
    expect(new Set(table.slotByKey.values()).size).toBe(GRID_SLOTS)
  })

  it('keeps hashes inside the grid', () => {
    for (let index = 0; index < 500; index += 1) {
      const value = slotHash(`provider/model-${index}`)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(GRID_SLOTS)
    }
  })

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
