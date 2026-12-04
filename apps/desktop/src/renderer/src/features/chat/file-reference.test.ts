import { describe, expect, it } from 'vitest'
import { fileReferenceCandidate } from './file-reference'

describe('inline file references', () => {
  it('accepts local file names and paths', () => {
    expect(fileReferenceCandidate('christmas-tree-pixi.html')).toBe('christmas-tree-pixi.html')
    expect(fileReferenceCandidate('src/main.ts')).toBe('src/main.ts')
    expect(fileReferenceCandidate('..\\assets\\logo.svg')).toBe('../assets/logo.svg')
    expect(fileReferenceCandidate('/usr/local/bin/tool')).toBe('/usr/local/bin/tool')
    expect(fileReferenceCandidate('.env')).toBe('.env')
    expect(fileReferenceCandidate('../outside.ts')).toBe('../outside.ts')
    expect(fileReferenceCandidate('D:\\work\\Makefile')).toBe('D:/work/Makefile')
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
    expect(fileReferenceCandidate('main.ts:42')).toBeNull()
    expect(fileReferenceCandidate('')).toBeNull()
    expect(fileReferenceCandidate(' src/main.ts')).toBeNull()
    expect(fileReferenceCandidate('README')).toBeNull()
  })
})
