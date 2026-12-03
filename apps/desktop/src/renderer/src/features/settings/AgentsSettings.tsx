import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react'
import {
  AGENT_DOCS,
  AGENT_LABELS,
  type AgentId,
  type AgentInstallResult,
  type AgentState
} from '@shared/agents'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'
import { HarnessMark } from '@/features/harness/HarnessMark'
import { Hint } from '@/features/hints/Hint'

const AGENTS: AgentId[] = ['omp', 'pi']

export function AgentsSettings({ open }: { open: boolean }): React.JSX.Element {
  const { t } = useTranslation()
  const [states, setStates] = useState<AgentState[]>([])
  const [scanning, setScanning] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<AgentId | null>(null)
  const [installing, setInstalling] = useState(false)
  const [result, setResult] = useState<AgentInstallResult | null>(null)
  const [restartHint, setRestartHint] = useState(false)
  const [copied, setCopied] = useState(false)
  const targetState = target ? states.find((state) => state.id === target) : undefined

  async function scan(): Promise<void> {
    setScanning(true)
    setError(null)
    try {
      const next = await window.odela.agents.scan()
      setStates(next)
      setRestartHint((current) =>
        current ? !next.every((state) => state.installed) : false
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('settings.agents.scanFailed'))
    } finally {
      setScanning(false)
    }
  }

  useEffect(() => {
    if (open) void scan()
  }, [open])

  async function install(): Promise<void> {
    if (!target) return
    setInstalling(true)
    setResult(null)
    try {
      const next = await window.odela.agents.install(target)
      setResult(next)
      if (next.ok) {
        setTarget(null)
        setRestartHint(Boolean(next.restartRequired))
        await scan()
      }
    } catch (reason) {
      setResult({
        id: target,
        ok: false,
        output: '',
        error: reason instanceof Error ? reason.message : t('settings.agents.installFailed')
      })
    } finally {
      setInstalling(false)
    }
  }

  return (
    <>
      <ItemGroup className="gap-3">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {scanning ? t('settings.agents.scanning') : t('settings.agents.localInstalls')}
          </p>
          <Button variant="ghost" size="sm" disabled={scanning || installing} onClick={() => void scan()}>
            {scanning ? (
              <LoaderCircle data-icon="inline-start" className="animate-spin" />
            ) : (
              <RefreshCw data-icon="inline-start" />
            )}
            {t('settings.agents.rescan')}
          </Button>
        </div>

        {restartHint ? (
          <Alert>
            <AlertDescription>{t('settings.agents.restartHint')}</AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {AGENTS.map((id) => {
          const state = states.find((item) => item.id === id)
          return (
            <Item key={id} variant="outline" className="bg-surface/40">
              <ItemMedia className="size-9">
                <HarnessMark harness={id} className="size-full" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>
                  {AGENT_LABELS[id]}
                  {state ? (
                    <Badge variant={state.installed ? 'secondary' : 'outline'}>
                      {state.installed
                        ? t('settings.agents.installed')
                        : t('settings.agents.notInstalled')}
                    </Badge>
                  ) : null}
                </ItemTitle>
                {state?.installed ? (
                  <Hint label={state.path}>
                    <ItemDescription className="flex min-w-0 items-center gap-2 font-mono text-xs">
                      <span className="truncate">{state.path}</span>
                      {state.version ? (
                        <span className="shrink-0 text-muted-foreground">{state.version}</span>
                      ) : null}
                    </ItemDescription>
                  </Hint>
                ) : (
                  <ItemDescription>
                    {state ? t('settings.agents.notFound') : t('settings.agents.scanning')}
                  </ItemDescription>
                )}
              </ItemContent>
              <ItemActions>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!state}
                  onClick={() => void window.odela.files.openExternal(AGENT_DOCS[id])}
                >
                  <ExternalLink data-icon="inline-start" />
                  {t('settings.agents.docs')}
                </Button>
                {state && !state.installed ? (
                  <Button
                    size="sm"
                    disabled={scanning || installing}
                    onClick={() => {
                      setCopied(false)
                      setResult(null)
                      setTarget(id)
                    }}
                  >
                    <Download data-icon="inline-start" />
                    {t('settings.agents.install')}
                  </Button>
                ) : null}
              </ItemActions>
            </Item>
          )
        })}
      </ItemGroup>

      <Dialog
        open={target !== null}
        onOpenChange={(next) => {
          if (!next && !installing) {
            setTarget(null)
            setResult(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('settings.agents.installTitle', {
                agent: target ? AGENT_LABELS[target] : ''
              })}
            </DialogTitle>
            <DialogDescription>{t('settings.agents.installDescription')}</DialogDescription>
          </DialogHeader>
          {target ? (
            <div className="flex flex-col gap-3">
              <div>
                <p className="mb-1 text-xs font-medium">{t('settings.agents.command')}</p>
                <pre className="overflow-x-auto rounded-md border border-border bg-state-hover p-3 font-mono text-xs">
                  {targetState?.installCommand ?? ''}
                </pre>
              </div>
              <p className="text-xs text-muted-foreground">
                {t('settings.agents.source')}: {AGENT_DOCS[target]}
              </p>
              {result && !result.ok ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    <div>{result.error ?? t('settings.agents.installFailed')}</div>
                    {result.output ? (
                      <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-xs">
                        {result.output}
                      </pre>
                    ) : null}
                  </AlertDescription>
                </Alert>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              disabled={installing}
              onClick={() => void navigator.clipboard.writeText(
                targetState?.installCommand ?? ''
              ).then(() => setCopied(true)).catch(() => undefined)}
            >
              {copied ? t('settings.agents.copied') : t('settings.agents.copy')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={installing}
              onClick={() => {
                setTarget(null)
                setResult(null)
              }}
            >
              {t('settings.agents.cancel')}
            </Button>
            <Button size="sm" disabled={!target || installing} onClick={() => void install()}>
              {installing ? t('settings.agents.installing') : t('settings.agents.installAction')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
