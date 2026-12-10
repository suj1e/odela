import { resolve } from 'node:path'

const IMAGE_ID = /^bg_[a-z0-9-]{1,64}$/i
const IMAGE_FILE = /^[a-z0-9._-]{1,120}\.(png|jpe?g)$/i

export function resolveBackgroundFile(root: string, id: string, file: string): string | null {
  if (!IMAGE_ID.test(id) || !IMAGE_FILE.test(file) || file.includes('..')) return null
  const candidate = resolve(root, id, file)
  const prefix = `${resolve(root)}${process.platform === 'win32' ? '\\' : '/'}`
  return candidate.startsWith(prefix) ? candidate : null
}
