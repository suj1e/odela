import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findDaemonBinary } from './daemon-launcher'

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'odela-launcher-'))
}

describe('findDaemonBinary', () => {
  it('prefers packaged resources/bin/odelad', () => {
    const dir = tempDir()
    const resources = join(dir, 'resources')
    mkdirSync(join(resources, 'bin'), { recursive: true })
    const target = join(resources, 'bin', 'odelad')
    writeFileSync(target, '', { mode: 0o755 })
    const found = findDaemonBinary({
      isPackaged: true,
      resourcesPath: resources,
      executablePath: join(dir, 'app', 'odela'),
      env: {},
      platform: 'linux',
    })
    expect(found).toBe(target)
  })

  it('falls back to executable directory and then PATH', () => {
    const dir = tempDir()
    const appDir = join(dir, 'app')
    const pathDir = join(dir, 'bin')
    mkdirSync(appDir, { recursive: true })
    mkdirSync(pathDir, { recursive: true })
    const inPath = join(pathDir, 'odelad')
    writeFileSync(inPath, '', { mode: 0o755 })
    expect(
      findDaemonBinary({
        isPackaged: false,
        resourcesPath: join(dir, 'resources'),
        executablePath: join(appDir, 'odela'),
        env: { PATH: pathDir },
        platform: 'linux',
      }),
    ).toBe(inPath)
    const sameDir = join(appDir, 'odelad')
    writeFileSync(sameDir, '', { mode: 0o755 })
    expect(
      findDaemonBinary({
        isPackaged: false,
        resourcesPath: join(dir, 'resources'),
        executablePath: join(appDir, 'odela'),
        env: { PATH: pathDir },
        platform: 'linux',
      }),
    ).toBe(sameDir)
  })

  it('returns null with clear failure when not found', () => {
    const dir = tempDir()
    expect(
      findDaemonBinary({
        isPackaged: true,
        resourcesPath: join(dir, 'resources'),
        executablePath: join(dir, 'app', 'odela'),
        env: { PATH: join(dir, 'empty') },
        platform: 'win32',
      }),
    ).toBeNull()
  })
})
