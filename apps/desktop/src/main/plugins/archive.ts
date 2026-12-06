import { mkdir } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { x as extractTar } from 'tar'

const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024
const MAX_EXTRACTED_BYTES = 256 * 1024 * 1024
const MAX_ENTRIES = 10_000

/** Read a plugin download with a hard byte cap instead of buffering it first. */
export async function readArchiveResponse(response: Response): Promise<Buffer> {
  const body = response.body
  if (!body) throw new Error('plugin download is empty')
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_ARCHIVE_BYTES) {
      await reader.cancel()
      throw new Error('plugin archive is too large')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

/**
 * Extract only regular files and directories. Rejecting links keeps
 * odela-plugin:// from resolving a path outside the plugin directory through
 * a symlink planted in the archive.
 */
export async function extractPluginArchive(file: string, cwd: string): Promise<void> {
  await mkdir(cwd, { recursive: true })
  let entries = 0
  let extracted = 0

  await extractTar({
    file,
    cwd,
    strict: true,
    filter: (path, entry) => {
      const parts = path.split(/[\\/]/)
      if (parts.includes('..') || isAbsolute(path)) {
        throw new Error('plugin archive contains an unsafe path')
      }
      entries += 1
      if (entries > MAX_ENTRIES) throw new Error('plugin archive contains too many entries')
      const entryType = 'type' in entry ? entry.type : 'File'
      if (entryType !== 'File' && entryType !== 'Directory') {
        throw new Error(`plugin archive contains an unsupported entry: ${entryType}`)
      }
      extracted += entry.size ?? 0
      if (extracted > MAX_EXTRACTED_BYTES) {
        throw new Error('plugin archive expands beyond the size limit')
      }
      return true
    }
  })
}
