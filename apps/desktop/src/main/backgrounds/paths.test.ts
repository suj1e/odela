import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveBackgroundFile } from './paths'

describe('background file paths', () => {
  it('resolves managed image paths', () => {
    const root = resolve('/tmp/odela-backgrounds')
    expect(resolveBackgroundFile(root, 'bg_abc123', 'image.jpg')).toBe(
      resolve(root, 'bg_abc123', 'image.jpg')
    )
  })

  it('rejects traversal and arbitrary files', () => {
    const root = resolve('/tmp/odela-backgrounds')
    expect(resolveBackgroundFile(root, '../outside', 'image.jpg')).toBeNull()
    expect(resolveBackgroundFile(root, 'bg_abc123', '../secret')).toBeNull()
    expect(resolveBackgroundFile(root, 'bg_abc123', 'script.js')).toBeNull()
  })
})
