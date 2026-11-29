import { describe, expect, it } from 'vitest'
import { languageFor } from './file-language'

describe('languageFor', () => {
  it('uses the official language descriptions', () => {
    expect(languageFor('main.tsx')?.name).toBe('TSX')
    expect(languageFor('main.ts')?.name).toBe('TypeScript')
    expect(languageFor('data.json')?.name).toBe('JSON')
    expect(languageFor('README.md')?.name).toBe('Markdown')
  })

  it('preserves the MDX and PYI aliases', () => {
    expect(languageFor('post.mdx')?.name).toBe('Markdown')
    expect(languageFor('types.pyi')?.name).toBe('Python')
  })

  it('returns null for unknown extensions', () => {
    expect(languageFor('file.unknown')).toBeNull()
  })
})
