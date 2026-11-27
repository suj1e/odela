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

export interface TerminalApi {
  create: (root: string, cols: number, rows: number) => Promise<string>
  input: (id: string, data: string) => Promise<void>
  resize: (id: string, cols: number, rows: number) => Promise<void>
  close: (id: string) => Promise<void>
  onData: (listener: (event: TerminalData) => void) => () => void
  onExit: (listener: (event: TerminalExit) => void) => () => void
}
