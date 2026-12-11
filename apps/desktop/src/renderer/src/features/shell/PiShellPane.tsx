import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Play, Square } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'

interface ShellResult {
  output?: string
  exitCode?: number
  cancelled?: boolean
  truncated?: boolean
  fullOutputPath?: string
}

export function PiShellPane({
  sessionId,
  onOpenFile
}: {
  sessionId: string
  onOpenFile?: (path: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [command, setCommand] = useState('')
  const [exclude, setExclude] = useState(false)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<ShellResult | null>(null)
  const [streamed, setStreamed] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(
    () =>
      window.odela.core.onEvent((event) => {
        if (event.type !== 'shell.updated' || event.sessionId !== sessionId) return
        setStreamed((current) => current + event.delta)
      }),
    [sessionId]
  )

  async function run(): Promise<void> {
    const value = command.trim()
    if (!value || running) return
    setRunning(true)
    setError(null)
    setResult(null)
    setStreamed('')
    try {
      const next = await window.odela.core.sessionShell(sessionId, 'run', value, exclude)
      setResult(next as ShellResult)
      setCommand('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setRunning(false)
    }
  }

  async function stop(): Promise<void> {
    try {
      await window.odela.core.sessionShell(sessionId, 'abort')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--app-glass-border)] px-3 py-2">
        <span className="text-[11px] text-muted-foreground">{t('panes.shell.context')}</span>
        <Badge variant="secondary">{exclude ? t('panes.shell.excluded') : t('panes.shell.inContext')}</Badge>
        {result?.truncated ? <Badge variant="outline">{t('panes.shell.truncated')}</Badge> : null}
        {typeof result?.exitCode === 'number' ? (
          <Badge variant={result.exitCode === 0 ? 'secondary' : 'destructive'}>
            {t('panes.shell.exit', { code: result.exitCode })}
          </Badge>
        ) : null}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        {result || error || running || streamed ? (
          <pre className="whitespace-pre-wrap break-words p-3 font-mono text-xs leading-5 text-foreground">
            {error ??
              (result?.output ||
                streamed ||
                (running ? t('panes.shell.running') : t('panes.shell.emptyOutput')))}
          </pre>
        ) : (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyTitle>{t('panes.shell.title')}</EmptyTitle>
              <EmptyDescription>{t('panes.shell.description')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </ScrollArea>

      <div className="shrink-0 border-t border-[var(--app-glass-border)] p-3">
        <div className="flex items-center gap-2">
          <Input
            value={command}
            placeholder={t('panes.shell.placeholder')}
            disabled={running}
            className="font-mono text-xs"
            onChange={(event) => setCommand(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void run()
              }
            }}
          />
          {running ? (
            <Button size="sm" variant="outline" onClick={() => void stop()}>
              <Square data-icon="inline-start" />
              {t('panes.shell.stop')}
            </Button>
          ) : (
            <Button size="sm" disabled={!command.trim()} onClick={() => void run()}>
              <Play data-icon="inline-start" />
              {t('panes.shell.run')}
            </Button>
          )}
        </div>
        {result?.fullOutputPath && onOpenFile ? (
          <Button
            variant="link"
            size="sm"
            className="mt-1 h-7 px-0 text-xs"
            onClick={() => onOpenFile(result.fullOutputPath ?? '')}
          >
            {t('panes.shell.openFullOutput')}
          </Button>
        ) : null}
        <label className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
          <Checkbox
            checked={exclude}
            disabled={running}
            onCheckedChange={(value) => setExclude(value === true)}
          />
          {t('panes.shell.exclude')}
        </label>
        <p className="mt-1 text-[10px] text-muted-foreground">{t('panes.shell.nonInteractive')}</p>
      </div>
    </div>
  )
}
