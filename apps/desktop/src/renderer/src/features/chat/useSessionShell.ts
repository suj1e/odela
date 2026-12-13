import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ShellRunState } from './ShellRunCard'

/** Runs Pi's bash from the composer and keeps the inline card in sync. */
export function useSessionShell(sessionId: string): {
  shellRun: ShellRunState | null
  runShell: (command: string, exclude: boolean) => Promise<void>
  stopShell: () => Promise<void>
} {
  const { t } = useTranslation()
  const [shellRun, setShellRun] = useState<ShellRunState | null>(null)

  useEffect(() => {
    setShellRun(null)
    return window.odela.core.onEvent((event) => {
      if (event.type !== 'shell.updated' || event.sessionId !== sessionId) return
      setShellRun((current) =>
        current && current.status === 'running'
          ? { ...current, output: current.output + event.delta }
          : current
      )
    })
  }, [sessionId])

  async function runShell(command: string, exclude: boolean): Promise<void> {
    if (shellRun?.status === 'running') return
    const id = `shell-${Date.now()}`
    setShellRun({ id, command, exclude, output: '', status: 'running' })
    try {
      const result = await window.odela.core.sessionShell(sessionId, 'run', command, exclude, id)
      const output = typeof result.output === 'string' ? result.output : ''
      const exitCode = typeof result.exitCode === 'number' ? result.exitCode : undefined
      setShellRun((current) =>
        current?.id === id
          ? {
              ...current,
              output: output || current.output,
              status: result.cancelled
                ? 'cancelled'
                : exitCode !== undefined && exitCode !== 0
                  ? 'error'
                  : 'completed',
              exitCode,
              truncated: result.truncated === true,
              fullOutputPath:
                typeof result.fullOutputPath === 'string' ? result.fullOutputPath : undefined
            }
          : current
      )
    } catch (error) {
      setShellRun((current) =>
        current?.id === id
          ? {
              ...current,
              status: 'error',
              error: error instanceof Error ? error.message : t('chat.shell.failed')
            }
          : current
      )
    }
  }

  async function stopShell(): Promise<void> {
    setShellRun((current) => (current ? { ...current, status: 'cancelled' } : current))
    try {
      await window.odela.core.sessionShell(sessionId, 'abort')
    } catch (error) {
      setShellRun((current) =>
        current
          ? {
              ...current,
              status: 'error',
              error: error instanceof Error ? error.message : t('chat.shell.failed')
            }
          : current
      )
    }
  }

  return { shellRun, runShell, stopShell }
}
