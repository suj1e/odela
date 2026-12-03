import { execFile } from 'node:child_process'
import { basename } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const OUTPUT_LIMIT = 4 * 1024 * 1024

/**
 * Finds cored processes launched from the bundled binary. Version upgrades use
 * this to stop a daemon left over from the previous install; it stays scoped to
 * the expected executable rather than killing every process named cored.
 */
export async function findCoreProcessIds(executable: string): Promise<number[]> {
  if (process.platform === 'win32') return findWindows(executable)
  return findUnix(executable)
}

async function findWindows(executable: string): Promise<number[]> {
  const escaped = executable.replaceAll("'", "''")
  const script = [
    `$target = '${escaped}'`,
    "$items = Get-CimInstance Win32_Process -Filter \"Name='cored.exe'\"",
    '$items | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.Equals($target, [System.StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { $_.ProcessId }'
  ].join('; ')
  const { stdout } = await run(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { maxBuffer: OUTPUT_LIMIT, windowsHide: true }
  )
  return parsePids(stdout)
}

async function findUnix(executable: string): Promise<number[]> {
  const { stdout } = await run('ps', ['-axo', 'pid=,command='], { maxBuffer: OUTPUT_LIMIT })
  return parseUnixProcesses(stdout, executable)
}

export function parseUnixProcesses(output: string, executable: string): number[] {
  const exact: number[] = []
  const fallback: number[] = []
  const expectedName = basename(executable)
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(.+)$/.exec(line)
    if (!match) continue
    const pid = Number(match[1])
    const command = match[2].trim()
    if (command === executable) exact.push(pid)
    else if (basename(command) === expectedName) fallback.push(pid)
  }
  // AppImage mounts each version under a temporary path, so an exact path can
  // differ from the installed one. The basename fallback is only used when no
  // exact match exists, keeping dev and packaged cores apart in normal use.
  return exact.length > 0 ? exact : fallback
}

function parsePids(output: string): number[] {
  const pids: number[] = []
  for (const line of output.split(/\r?\n/)) {
    const value = Number(line.trim().replace(/^\uFEFF/, ''))
    if (Number.isInteger(value) && value > 0) pids.push(value)
  }
  return pids
}
