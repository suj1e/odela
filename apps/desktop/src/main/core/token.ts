import { readFile, stat } from 'node:fs/promises'

export class CoreTokenError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'CoreTokenError'
  }
}

export async function readCoreToken(tokenPath: string): Promise<string> {
  const info = await stat(tokenPath)
  if (process.platform !== 'win32' && (info.mode & 0o077) !== 0) {
    throw new CoreTokenError(`core token is readable by other users: ${tokenPath}`)
  }

  const token = (await readFile(tokenPath, 'utf8')).trim()
  if (!token) throw new CoreTokenError(`core token is empty: ${tokenPath}`)
  return token
}
