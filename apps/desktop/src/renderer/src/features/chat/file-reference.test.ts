import { describe, expect, it } from 'vitest'
import { fileReferenceCandidate } from './file-reference'

describe('inline file references', () => {
  it('accepts workspace file names and paths', () => {
    expect(fileReferenceCandidate('christmas-tree-pixi.html')).toBe('christmas-tree-pixi.html')
    expect(fileReferenceCandidate('src/main.ts')).toBe('src/main.ts')
    expect(fileReferenceCandidate('..\\assets\\logo.svg')).toBeNull()
    expect(fileReferenceCandidate('.env')).toBe('.env')
  })

  it('normalizes Windows absolute paths', () => {
    expect(fileReferenceCandidate('D:\\dev\\mctree\\pixel-pet-pixi.html')).toBe(
      'D:/dev/mctree/pixel-pet-pixi.html'
    )
    expect(fileReferenceCandidate('C:/work/page.tsx')).toBe('C:/work/page.tsx')
  })

  it('leaves commands, code, links and line anchors alone', () => {
    expect(fileReferenceCandidate('useState')).toBeNull()
    expect(fileReferenceCandidate('npm run build')).toBeNull()
    expect(fileReferenceCandidate('https://example.com/a.png')).toBeNull()
    expect(fileReferenceCandidate('../outside.ts')).toBeNull()
    expect(fileReferenceCandidate('main.ts:42')).toBeNull()
    expect(fileReferenceCandidate('')).toBeNull()
    expect(fileReferenceCandidate(' src/main.ts')).toBeNull()
    expect(fileReferenceCandidate('README')).toBeNull()
  })
})
