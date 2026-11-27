export const TERMINAL_IPC = {
  create: 'terminal:create',
  input: 'terminal:input',
  resize: 'terminal:resize',
  close: 'terminal:close',
  data: 'terminal:data',
  exit: 'terminal:exit'
} as const

export interface TerminalData {
  id: string
  data: string
}

export interface TerminalExit {
  id: string
  exitCode: number
  signal?: number
}
