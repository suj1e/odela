import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

// GUI launches inherit launchd's minimal PATH (/usr/bin:/bin:/usr/sbin:/sbin)
// instead of the user's shell PATH. Harnesses installed in ~/bin, Homebrew, or
// a version manager are then invisible to core and to the agent scanner.
const SHELL_TIMEOUT_MS = 3_000
const MAX_PATH_CHARS = 32 * 1024

// Directories a GUI launch cannot know about. They are appended after the
// shell and inherited PATH so a user's own ordering always wins.
function fallbackPathDirs(): string[] {
  const home = homedir()
  const dirs = [
    join(home, '.local', 'bin'),
    join(home, 'bin'),
    join(home, '.bin'),
    join(home, 'local', 'bin'),
    join(home, '.bun', 'bin'),
    join(home, '.pi', 'agent', 'install', 'bin')
  ]
  if (process.platform === 'win32') return dirs
  return [...dirs, '/opt/homebrew/bin', '/usr/local/bin']
}

/**
 * Joins PATH groups in order, dropping empty and duplicate entries. Windows
 * compares case-insensitively because PATH itself does.
 */
export function mergePathEntries(groups: string[][]): string {
  const seen = new Set<string>()
  const entries: string[] = []
  for (const group of groups) {
    for (const raw of group) {
      const entry = raw.trim()
      if (!entry) continue
      const key = process.platform === 'win32' ? entry.toLowerCase() : entry
      if (seen.has(key)) continue
      seen.add(key)
      entries.push(entry)
    }
  }
  return entries.join(delimiter)
}

function readLoginShellPath(): Promise<string | null> {
  if (process.platform === 'win32') return Promise.resolve(null)
  const shell = process.env.SHELL?.trim() || '/bin/zsh'
  const { promise, resolve } = Promise.withResolvers<string | null>()
  let settled = false
  let output = ''
  let timer: NodeJS.Timeout | undefined
  const finish = (value: string | null): void => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    resolve(value)
  }
  const child = spawn(shell, ['-ilc', 'printf %s "$PATH"'], {
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true
  })
  timer = setTimeout(() => {
    child.kill('SIGKILL')
    finish(null)
  }, SHELL_TIMEOUT_MS)
  child.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString()
    if (output.length > MAX_PATH_CHARS) {
      child.kill('SIGKILL')
      finish(null)
    }
  })
  child.on('error', () => finish(null))
  child.on('close', (code) => {
    const value = output.trim()
    // A login shell can print rc noise; only a single absolute-path list is safe
    // to merge into the process environment.
    if (code !== 0 || !value.includes('/') || /[\r\n]/.test(value)) return finish(null)
    finish(value)
  })
  return promise
}

let launchPath: Promise<string> | null = null

/**
 * Resolves the PATH GUI-spawned children should inherit, then applies it to
 * this process so every later spawn (core, agent probes, installers) sees it.
 * Memoized; resolves with the inherited PATH if the shell cannot be read.
 */
export function prepareLaunchPath(): Promise<string> {
  launchPath ??= (async () => {
    const shellPath = await readLoginShellPath()
    const inherited = process.env.PATH ?? ''
    const merged = mergePathEntries([
      shellPath ? shellPath.split(delimiter) : [],
      inherited.split(delimiter),
      fallbackPathDirs()
    ])
    process.env.PATH = merged
    return merged
  })()
  return launchPath
}
