import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isInside } from './paths'
import type { PluginRecord, RollbackRecord } from './records'

/** Move the current managed installation aside so one version can be restored. */
export async function backupRecord(
  root: string,
  previous: PluginRecord | undefined
): Promise<RollbackRecord | null> {
  if (!previous || previous.source.kind === 'local' || !isInside(root, previous.directory)) {
    return null
  }
  if (previous.rollback && isInside(root, previous.rollback.directory)) {
    await rm(previous.rollback.directory, { recursive: true, force: true })
  }
  const directory = join(root, '.rollback', `${previous.manifest.id}-${Date.now()}-${randomUUID()}`)
  await mkdir(dirname(directory), { recursive: true })
  await rename(previous.directory, directory)
  return {
    manifest: previous.manifest,
    source: previous.source,
    directory,
    archiveSha256: previous.archiveSha256
  }
}

/** Swap the current installation with its saved rollback record. */
export async function rollbackRecord(root: string, record: PluginRecord): Promise<PluginRecord> {
  if (!record.rollback) throw new Error('no rollback is available')
  if (record.rollback.source.kind === 'local') throw new Error('invalid rollback record')
  const rollback = record.rollback
  if (!isInside(root, rollback.directory)) throw new Error('invalid rollback directory')
  const target = join(root, record.manifest.id)
  let nextRollback: RollbackRecord | null = null
  let restored = false
  try {
    if (record.source.kind !== 'local' && isInside(root, record.directory)) {
      const directory = join(
        root,
        '.rollback',
        `${record.manifest.id}-${Date.now()}-${randomUUID()}`
      )
      await mkdir(dirname(directory), { recursive: true })
      await rename(record.directory, directory)
      nextRollback = {
        manifest: record.manifest,
        source: record.source,
        directory,
        archiveSha256: record.archiveSha256
      }
    }
    await rm(target, { recursive: true, force: true })
    await rename(rollback.directory, target)
    restored = true
    return {
      manifest: rollback.manifest,
      source: rollback.source,
      enabled: record.enabled,
      directory: target,
      archiveSha256: rollback.archiveSha256,
      rollback: nextRollback
    }
  } catch (error) {
    if (restored) await rename(target, rollback.directory).catch(() => undefined)
    if (nextRollback) {
      await rm(target, { recursive: true, force: true }).catch(() => undefined)
      await rename(nextRollback.directory, record.directory).catch(() => undefined)
    }
    throw error
  }
}
