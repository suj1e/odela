import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { spawn, type IPty } from 'node-pty'

export class TerminalHost {
  readonly #onData: (id: string, data: string) => void
  readonly #onExit: (id: string, exitCode: number, signal?: number) => void
  readonly #terminals = new Map<string, IPty>()

  constructor(
    onData: (id: string, data: string) => void,
    onExit: (id: string, exitCode: number, signal?: number) => void
  ) {
    this.#onData = onData
    this.#onExit = onExit
  }

  create(root: string, cols: number, rows: number): string {
    const id = randomUUID()
    const shell =
      process.platform === 'win32'
        ? (process.env.COMSPEC ?? 'cmd.exe')
        : (process.env.SHELL ?? '/bin/zsh')

    const pty = spawn(shell, [], {
      name: 'xterm-256color',
      cols: clamp(cols, 2, 500),
      rows: clamp(rows, 2, 500),
      cwd: root || homedir(),
      env: {
        ...(process.env as Record<string, string>),
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor'
      }
    })

    pty.onData((data) => this.#onData(id, data))
    pty.onExit(({ exitCode, signal }) => {
      this.#terminals.delete(id)
      this.#onExit(id, exitCode, signal)
    })

    this.#terminals.set(id, pty)
    return id
  }

  input(id: string, data: string): void {
    this.#terminals.get(id)?.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    this.#terminals.get(id)?.resize(clamp(cols, 2, 500), clamp(rows, 2, 500))
  }

  close(id: string): void {
    const pty = this.#terminals.get(id)
    if (!pty) return
    this.#terminals.delete(id)
    pty.kill()
  }

  destroy(): void {
    for (const pty of this.#terminals.values()) pty.kill()
    this.#terminals.clear()
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.floor(value)))
}
