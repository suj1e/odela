export type AgentId = 'omp' | 'pi'

export interface AgentState {
  id: AgentId
  installed: boolean
  path?: string
  version?: string
  installCommand: string
}

export interface AgentInstallResult {
  id: AgentId
  ok: boolean
  output: string
  error?: string
  restartRequired?: boolean
}

export interface AgentInstallInvocation {
  command: string
  args: string[]
  display: string
}

export interface AgentsApi {
  scan: () => Promise<AgentState[]>
  install: (agent: AgentId) => Promise<AgentInstallResult>
}

export const AGENTS_IPC = {
  scan: 'agents:scan',
  install: 'agents:install'
} as const

export const AGENT_DOCS: Record<AgentId, string> = {
  omp: 'https://omp.sh/docs/quickstart',
  pi: 'https://docs.pi.dev/latest/quickstart'
}

export const AGENT_LABELS: Record<AgentId, string> = {
  omp: 'OMP',
  pi: 'Pi'
}
