import { spawn } from 'node:child_process'
import { constants as fsConstants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import {
  AGENT_LABELS,
  type AgentId,
  type AgentInstallInvocation,
  type AgentInstallResult,
  type AgentState
} from '../shared/agents'

const MAX_OUTPUT = 64 * 1024
const VERSION_TIMEOUT_MS = 4_000
const INSTALL_TIMEOUT_MS = 5 * 60_000

export function agentInstallInvocation(
  agent: AgentId,
  platform: string
): AgentInstallInvocation {
  const powershell = platform === 'win32'
  if (agent === 'omp') {
    return powershell
      ? {
          command: 'powershell.exe',
          args: ['-NoProfile', '-NonInteractive', '-Command', 'irm https://omp.sh/install.ps1 | iex'],
          display: 'irm https://omp.sh/install.ps1 | iex'
        }
      : {
          command: '/bin/sh',
          args: ['-c', 'curl -fsSL https://omp.sh/install | sh'],
          display: 'curl -fsSL https://omp.sh/install | sh'
        }
  }
  return powershell
    ? {
        command: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-Command', 'irm https://pi.dev/install.ps1 | iex'],
        display: 'irm https://pi.dev/install.ps1 | iex'
      }
    : {
        command: '/bin/sh',
        args: ['-c', 'curl -fsSL https://pi.dev/install.sh | sh'],
        display: 'curl -fsSL https://pi.dev/install.sh | sh'
      }
}

const BINARY_NAMES: Record<AgentId, string[]> = {
  omp: process.platform === 'win32' ? ['omp.exe', 'omp.cmd', 'omp.bat', 'omp'] : ['omp'],
  pi: process.platform === 'win32' ? ['pi.exe', 'pi.cmd', 'pi.bat', 'pi'] : ['pi']
}

function executableDirs(): string[] {
  const home = homedir()
  return [
    ...(process.env.PATH ?? '').split(delimiter),
    join(home, '.local', 'bin'),
    join(home, 'bin'),
    join(home, '.bin'),
    join(home, 'local', 'bin'),
    join(home, '.bun', 'bin'),
    join(home, '.pi', 'agent', 'install', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin'
  ].filter((entry, index, all) => Boolean(entry) && all.indexOf(entry) === index)
}

async function isExecutable(file: string): Promise<boolean> {
  try {
    const info = await stat(file)
    if (!info.isFile()) return false
    if (process.platform === 'win32') return true
    await access(file, fsConstants.X_OK)
    return true
  } catch {
    return false
  }
}

async function findExecutable(agent: AgentId): Promise<string | null> {
  for (const dir of executableDirs()) {
    for (const name of BINARY_NAMES[agent]) {
      const file = join(dir, name)
      if (await isExecutable(file)) return file
    }
  }
  return null
}

interface CaptureResult {
  code: number | null
  output: string
  error?: string
}

function capture(
  command: string,
  args: string[],
  timeoutMs: number,
  windowsVerbatimArguments = false
): Promise<CaptureResult> {
  const { promise, resolve } = Promise.withResolvers<CaptureResult>()
  let output = ''
  let settled = false
  let timer: NodeJS.Timeout | undefined
  const finish = (result: CaptureResult): void => {
    if (settled) return
    settled = true
    if (timer) clearTimeout(timer)
    resolve({ ...result, output: result.output.slice(-MAX_OUTPUT) })
  }
  const child = spawn(command, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    windowsVerbatimArguments,
    env: process.env
  })
  timer = setTimeout(() => {
    child.kill()
    finish({ code: null, output, error: 'timeout' })
  }, timeoutMs)
  child.stdout?.on('data', (chunk: Buffer) => {
    output += chunk.toString()
  })
  child.stderr?.on('data', (chunk: Buffer) => {
    output += chunk.toString()
  })
  child.on('error', (error) => finish({ code: null, output, error: error.message }))
  child.on('close', (code) => finish({ code, output }))
  return promise
}

async function readVersion(file: string): Promise<string | undefined> {
  const lower = file.toLowerCase()
  const windowsScript = process.platform === 'win32' && (lower.endsWith('.cmd') || lower.endsWith('.bat'))
  const result = windowsScript
    ? await capture(
        process.env.ComSpec ?? 'cmd.exe',
        ['/d', '/s', '/c', `"${file}" --version`],
        VERSION_TIMEOUT_MS,
        true
      )
    : await capture(file, ['--version'], VERSION_TIMEOUT_MS)
  if (result.code !== 0) return undefined
  const text = result.output.trim().split(/\r?\n/).find(Boolean)
  if (!text) return undefined
  return text.slice(0, 160)
}

async function scanAgent(agent: AgentId): Promise<AgentState> {
  const file = await findExecutable(agent)
  const installCommand = agentInstallInvocation(agent, process.platform).display
  if (!file) return { id: agent, installed: false, installCommand }
  return {
    id: agent,
    installed: true,
    path: file,
    version: await readVersion(file),
    installCommand
  }
}

export async function scanAgents(): Promise<AgentState[]> {
  return Promise.all([scanAgent('omp'), scanAgent('pi')])
}

export async function installAgent(agent: AgentId): Promise<AgentInstallResult> {
  const invocation = agentInstallInvocation(agent, process.platform)
  const result = await capture(invocation.command, invocation.args, INSTALL_TIMEOUT_MS)
  const state = await scanAgent(agent)
  const ok = result.code === 0 && !result.error
  const error =
    result.error ??
    (result.code !== 0
      ? `${AGENT_LABELS[agent]} installer exited with code ${result.code ?? 'unknown'}`
      : undefined)
  return {
    id: agent,
    ok,
    output: result.output,
    ...(error ? { error } : {}),
    ...(ok && !state.installed ? { restartRequired: true } : {})
  }
}
