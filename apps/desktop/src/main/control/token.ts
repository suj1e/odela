import { randomBytes } from 'node:crypto'
import { closeSync, mkdirSync, openSync, renameSync, rmSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'

export function newControlToken(): string {
  return randomBytes(32).toString('hex')
}

export function writeControlToken(tokenPath: string, token: string): void {
  mkdirSync(dirname(tokenPath), { recursive: true, mode: 0o700 })

  const tempPath = `${tokenPath}.tmp-${process.pid}-${Date.now()}`
  const fd = openSync(tempPath, 'w', 0o600)
  try {
    writeSync(fd, `${token}\n`)
  } finally {
    closeSync(fd)
  }

  try {
    renameSync(tempPath, tokenPath)
  } catch {
    rmSync(tokenPath, { force: true })
    renameSync(tempPath, tokenPath)
  }
}
