import { execFile } from 'node:child_process'
import { basename } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const OUTPUT_LIMIT = 4 * 1024 * 1024

/**
 * Finds odela-core processes launched from the bundled binary. Version upgrades
 * use this to stop a daemon left over from the previous install.
 */
export async function findCoreProcessIds(executable: string): Promise<number[]> {
  if (process.platform === 'win32') return findWindows(executable)
  return findUnix(executable)
}

async function findWindows(executable: string): Promise<number[]> {
  const escaped = executable.replaceAll("'", "''")
  const script = [
    `$target = '${escaped}'`,
    "$items = @(Get-CimInstance Win32_Process -Filter \"Name='odela-core.exe'\")",
    "$exact = @($items | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.Equals($target, [System.StringComparison]::OrdinalIgnoreCase) })",
    // A dev or pre-upgrade daemon can own the socket from another binary path.
    // If no exact install match exists, fall back to odela-core by name so the
    // mismatch cannot leave the new desktop permanently disconnected.
    "if ($exact.Count -gt 0) { $exact | ForEach-Object { $_.ProcessId } } else { $items | ForEach-Object { $_.ProcessId } }"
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
