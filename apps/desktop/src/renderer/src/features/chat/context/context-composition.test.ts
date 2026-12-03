import { describe, expect, it } from 'vitest'
import { parseContextComposition } from './context-composition'

describe('OMP context composition', () => {
  it('parses the real /context command output', () => {
    const parsed = parseContextComposition(
      [
        'Context window: 1000000 tokens (2% used)',
        '  System prompt    [░░░░] 0%  3835 tokens',
        '  System tools     [█░░░] 1%  6818 tokens',
        '  Instruction files [░░░░] 0%  1720 tokens',
        '  Skills           [░░░░] 0%  436 tokens',
        '  Auto-compact buf [████] 31%  310000 tokens',
        '  Free             [████] 66%  660000 tokens'
      ].join('\n')
    )
    expect(parsed?.contextWindow).toBe(1_000_000)
    expect(parsed?.categories.map((row) => [row.label, row.tokens])).toEqual([
      ['chat.context.composition.systemPrompt', 3835],
      ['chat.context.composition.systemTools', 6818],
      ['chat.context.composition.instructionFiles', 1720],
      ['chat.context.composition.skills', 436],
      ['chat.context.composition.autoCompactBuffer', 310000],
      ['chat.context.composition.freeSpace', 660000]
    ])
  })

  it('accepts the detailed OMP TUI rows and nested tool labels', () => {
    const parsed = parseContextComposition(
      [
        'System Prompt 8.6K · 0.9%',
        'Instruction Files 1.4K · 0.1%',
        'Skills 455 · <0.1%',
        'Built-in Tools 6.3K · 0.6%',
        'Custom Tools 0 · 0.0%',
        'User / Developer Messages 12K · 1.2%',
        'Assistant Messages 478 · <0.1%',
        'Assistant Thinking 61K · 6.1%',
        'Tool Calls 38K · 3.8%',
        'Tool Output 125K · 12.5%',
        '  bash 83K · 8.3%',
        '  eval 24K · 2.4%',
        '  read 17K · 1.7%',
        '  edit 446 · <0.1%',
        'Auto-Compact Buffer 310K · 31.0%',
        'Free Space 436K · 43.6%'
      ].join('\n')
    )
    expect(parsed?.categories).toHaveLength(16)
    expect(parsed?.categories[0]).toEqual(expect.objectContaining({ label: 'chat.context.composition.systemPrompt', tokens: 8600, percent: 0.9, depth: 0 }))
    expect(parsed?.categories.find((row) => row.label === 'chat.context.composition.toolOutput')).toEqual(expect.objectContaining({ tokens: 125000, percent: 12.5, depth: 0 }))
    expect(parsed?.categories.find((row) => row.label === 'bash')).toEqual(expect.objectContaining({ tokens: 83000, percent: 8.3, depth: 1 }))
    expect(parsed?.categories.at(-1)).toEqual(expect.objectContaining({ label: 'chat.context.composition.freeSpace', tokens: 436000, percent: 43.6, depth: 0 }))
  })

  it('returns undefined when no composition rows are present', () => {
    expect(parseContextComposition('Context usage is unavailable.')).toBeUndefined()
    expect(parseContextComposition(undefined)).toBeUndefined()
  })
})
