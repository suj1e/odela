import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveProductVersion } from './product-version'

describe('resolveProductVersion', () => {
  it('returns app version when packaged', () => {
    expect(resolveProductVersion(true, '0.1.0', '/app', '/app/out/main')).toBe('0.1.0')
  })

  it('reads product package.json in dev instead of Electron version', () => {
    const dir = mkdtempSync(join(tmpdir(), 'odela-version-'))
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '0.1.9' }))
    expect(resolveProductVersion(false, '45.8.2', dir, join(dir, 'out', 'main'))).toBe('0.1.9')
  })

  it('falls back to app version only if package.json is unreadable', () => {
    const dir = mkdtempSync(join(tmpdir(), 'odela-version-empty-'))
    expect(resolveProductVersion(false, '45.8.2', dir, join(dir, 'out', 'main'))).toBe('45.8.2')
  })
})
