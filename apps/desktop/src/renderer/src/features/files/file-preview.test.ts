import { describe, expect, it } from 'vitest'
import { previewKind, resolveWorkspacePath } from './file-preview'

describe('file preview kinds', () => {
  it('detects supported previews by extension', () => {
    expect(previewKind('README.md')).toBe('markdown')
    expect(previewKind('docs/readme.markdown')).toBe('markdown')
    expect(previewKind('page.mdx')).toBe('markdown')
    expect(previewKind('diagram.mmd')).toBe('mermaid')
    expect(previewKind('flow.mermaid')).toBe('mermaid')
    expect(previewKind('logo.svg')).toBe('svg')
    expect(previewKind('photo.png')).toBeNull()
    expect(previewKind('main.ts')).toBeNull()
  })

  it('resolves relative file references inside the current directory', () => {
    expect(resolveWorkspacePath('docs/readme.md', './image.png')).toBe('docs/image.png')
    expect(resolveWorkspacePath('docs/readme.md', '../assets/logo.svg')).toBe('assets/logo.svg')
    expect(resolveWorkspacePath('README.md', 'image.png')).toBe('image.png')
    expect(resolveWorkspacePath('docs/readme.md', '/root.png')).toBe('root.png')
    expect(resolveWorkspacePath('docs/readme.md', './guide.md#start')).toBe('docs/guide.md')
  })

  it('rejects external references and paths escaping the workspace', () => {
    expect(resolveWorkspacePath('docs/readme.md', 'https://example.com/a.png')).toBeNull()
    expect(resolveWorkspacePath('docs/readme.md', '../../outside.png')).toBeNull()
    expect(resolveWorkspacePath('README.md', '#section')).toBeNull()
  })
})
