import { describe, expect, it } from 'vitest'
import { buildChartData, categoryColor, isFreeCategory } from './context-chart'

describe('context chart data', () => {
  it('uses only depth-zero composition rows', () => {
    const data = buildChartData({
      categories: [
        { id: 'system-prompt', label: 'System prompt', tokens: 6000, percent: 3, depth: 0 },
        { id: 'messages', label: 'Messages', tokens: 70000, percent: 35, depth: 0 },
        { id: 'tool-output', label: 'Tool output', tokens: 9000, percent: 4.5, depth: 1 },
        { id: 'free', label: 'Free space', tokens: 76000, percent: 38, depth: 0 }
      ],
      windowTokens: 200000,
      accent: '#14b8a6'
    })
    expect(data.total).toBe(200000)
    expect(data.segments.map((segment) => segment.id)).toEqual([
      'system-prompt',
      'messages',
      'free'
    ])
    expect(data.segments[0].color).toBe('#3b82f6')
    expect(data.segments[2].free).toBe(true)
  })

  it('keeps a real used/free split when composition is unavailable', () => {
    const data = buildChartData({
      windowTokens: 200000,
      used: 124000,
      limit: 200000,
      accent: '#14b8a6'
    })
    expect(data.total).toBe(200000)
    expect(data.segments).toHaveLength(2)
    expect(data.segments[0]).toMatchObject({
      id: 'used',
      tokens: 124000,
      percent: 62,
      color: '#14b8a6'
    })
    expect(data.segments[1]).toMatchObject({
      id: 'free',
      tokens: 76000,
      percent: 38,
      free: true
    })
  })

  it('does not invent free space without a real window', () => {
    const data = buildChartData({
      windowTokens: 0,
      used: 124000,
      accent: '#14b8a6'
    })
    expect(data.total).toBe(124000)
    expect(data.segments).toHaveLength(1)
    expect(data.segments[0].id).toBe('used')
  })

  it('returns an empty chart without usage', () => {
    expect(
      buildChartData({ windowTokens: 0, accent: '#14b8a6' })
    ).toEqual({ segments: [], total: 0 })
  })

  it('maps free categories and unknown ids safely', () => {
    expect(isFreeCategory('free')).toBe(true)
    expect(isFreeCategory('free-space')).toBe(true)
    expect(isFreeCategory('messages')).toBe(false)
    expect(categoryColor('system-context')).toBe('#8b5cf6')
    expect(categoryColor('made-up')).toBe('#94a3b8')
  })
})
