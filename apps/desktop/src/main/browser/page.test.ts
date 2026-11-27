import { describe, expect, it } from 'vitest'
import {
  clickScript,
  collectMatchesScript,
  fillScript,
  focusScript,
  normalizeMatches,
  normalizeSnapshotElements,
  SNAPSHOT_SCRIPT
} from './page'

describe('page scripts', () => {
  it('compile with awkward selectors and text', () => {
    const sources = [
      SNAPSHOT_SCRIPT,
      collectMatchesScript('quote " and \\ backslash', true),
      clickScript('a[href="x"]'),
      fillScript('.field', 'line1\nline2 "quoted"'),
      focusScript('#target')
    ]
    for (const source of sources) {
      expect(() => new Function(source)).not.toThrow()
    }
  })
})

describe('normalizeSnapshotElements', () => {
  it('keeps contract-shaped elements and strips extras', () => {
    const elements = normalizeSnapshotElements([
      {
        ref: '#search',
        role: 'searchbox',
        name: 'Search',
        tag: 'input',
        value: 'query',
        selector: 'ignored'
      },
      { ref: '#bad', role: 'button', tag: 'button' },
      { not: 'an element' },
      null
    ])

    expect(elements).toEqual([
      { ref: '#search', role: 'searchbox', name: 'Search', tag: 'input', value: 'query' }
    ])
  })

  it('tolerates non-array payloads from the page', () => {
    expect(normalizeSnapshotElements(undefined)).toEqual([])
    expect(normalizeSnapshotElements({ length: 2 })).toEqual([])
  })
})

describe('normalizeMatches', () => {
  it('keeps non-empty strings only', () => {
    expect(normalizeMatches(['a', '', 3, null, 'b'])).toEqual(['a', 'b'])
    expect(normalizeMatches('nope')).toEqual([])
  })
})
