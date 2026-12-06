import { describe, expect, it, vi } from 'vitest'
import { parseChangelog } from './changelog'

vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => process.cwd() }
}))

describe('parseChangelog', () => {
  it('parses real CHANGELOG.md sections into ordered entries', () => {
    const markdown = `# Changelog

## [0.1.33] - 2026-12-04

- feat(desktop): add plugin tabs with PDF and DOCX viewers (#150)
- fix(desktop): contain long error text (#131)

## [0.1.32] - 2026-12-04

- feat(desktop): open local files in independent document tabs (#148)
`
    expect(parseChangelog(markdown)).toEqual([
      {
        version: '0.1.33',
        date: '2026-12-04',
        notes: [
          'feat(desktop): add plugin tabs with PDF and DOCX viewers (#150)',
          'fix(desktop): contain long error text (#131)'
        ]
      },
      {
        version: '0.1.32',
        date: '2026-12-04',
        notes: ['feat(desktop): open local files in independent document tabs (#148)']
      }
    ])
  })

  it('drops malformed sections and stray content', () => {
    const markdown = `# Changelog

- stray bullet before any section

## Unreleased

- should be ignored

## [0.1.1]

- heading without a date is ignored

## 0.1.0 - 2026-01-01

- heading without brackets is ignored

## [0.1.2] - not-a-date

- ignored because the date is malformed

## [1.0.0] - 2026-02-01

- real note

### sub heading inside a section

- another real note

## [1.0.1] - 2026-02-02

## [1.0.2] - 2026-02-03

- kept
`
    expect(parseChangelog(markdown)).toEqual([
      { version: '1.0.0', date: '2026-02-01', notes: ['real note', 'another real note'] },
      { version: '1.0.2', date: '2026-02-03', notes: ['kept'] }
    ])
  })

  it('handles CRLF, asterisk bullets and version prefixes', () => {
    const markdown =
      '## [v2.0.0] - 2026-03-01\r\n\r\n* first\r\n* second\r\n\r\n## [1.9.0] - 2026-02-20\r\n\r\n- older\r\n'
    expect(parseChangelog(markdown)).toEqual([
      { version: '2.0.0', date: '2026-03-01', notes: ['first', 'second'] },
      { version: '1.9.0', date: '2026-02-20', notes: ['older'] }
    ])
  })

  it('caps entries at the limit while keeping newest first', () => {
    const sections = Array.from({ length: 15 }, (_, index) => {
      const version = `0.1.${14 - index}`
      return `## [${version}] - 2026-01-${String(15 - index).padStart(2, '0')}\n\n- note ${version}\n`
    }).join('\n')

    const entries = parseChangelog(sections)
    expect(entries).toHaveLength(12)
    expect(entries[0].version).toBe('0.1.14')
    expect(entries[11].version).toBe('0.1.3')
    expect(parseChangelog(sections, 2).map((entry) => entry.version)).toEqual([
      '0.1.14',
      '0.1.13'
    ])
  })

  it('returns an empty history for empty or unusable input', () => {
    expect(parseChangelog('')).toEqual([])
    expect(parseChangelog('# Changelog\n\nNo releases yet.\n')).toEqual([])
  })
})
