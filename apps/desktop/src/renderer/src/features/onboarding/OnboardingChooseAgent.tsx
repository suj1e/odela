import { useTranslation } from 'react-i18next'
import { Check, Copy, Download, ExternalLink, LoaderCircle, Sparkles } from 'lucide-react'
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
import { HarnessMark } from '@/features/harness/HarnessMark'

const AGENTS: AgentId[] = ['omp', 'pi']

export function OnboardingChooseAgent({
  agents,
  scanning,
  selected,
  target,
  targetState,
  targetLabel,
  installing,
  installResult,
  restartHint,
  copied,
  onSelect,
  onInstall,
  onCancel,
  onConfirm,
  onCopy,
  onDocs
}: {
  agents: AgentState[]
  scanning: boolean
  selected: AgentId
  target: AgentId | null
  targetState?: AgentState
  targetLabel: string
  installing: boolean
  installResult: AgentInstallResult | null
  restartHint: boolean
  copied: boolean
  onSelect: (agent: AgentId) => void
  onInstall: (agent: AgentId) => void
  onCancel: () => void
  onConfirm: () => void
  onCopy: () => void
  onDocs: (agent: AgentId) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <>
      <div data-onboarding-content className="max-w-[620px]">
        <p className="mb-5 text-[10px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
          {t('onboarding.agent.eyebrow')}
        </p>
        <h1 className="max-w-[600px] text-[clamp(2.4rem,5vw,4.4rem)] leading-[0.98] font-semibold tracking-[-0.055em] text-balance">
          {t('onboarding.agent.title')}
        </h1>
        <p className="mt-6 max-w-[540px] text-[15px] leading-[1.7] text-muted-foreground">
          {t('onboarding.agent.description')}
        </p>

        <div className="mt-8 flex flex-col gap-2.5">
          {AGENTS.map((id) => {
            const state = agents.find((agent) => agent.id === id)
            const isSelected = selected === id
            return (
              <div key={id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onSelect(id)
                    }
                  }}
                  className={
                    isSelected
                      ? 'onboarding-agent-card onboarding-agent-card-selected w-full text-left'
                      : 'onboarding-agent-card w-full text-left'
                  }
                  aria-pressed={isSelected}
                >
                  <HarnessMark harness={id} className="size-10 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[14px] font-semibold">
                      {AGENT_LABELS[id]}
                      {state ? (
                        <Badge variant={state.installed ? 'secondary' : 'outline'}>
                          {state.installed
                            ? t('onboarding.agent.installed')
                            : t('onboarding.agent.notInstalled')}
                        </Badge>
                      ) : null}
                    </span>
                    <span className="mt-1 block truncate font-mono text-[10px] text-muted-foreground">
                      {state?.installed
                        ? `${state.path ?? ''} · ${state.version ?? ''}`
                        : scanning
                          ? t('onboarding.agent.scanning')
                          : t('onboarding.agent.notFound')}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(event) => {
                        event.stopPropagation()
                        onDocs(id)
                      }}
                    >
                      <ExternalLink data-icon="inline-start" />
                      {t('onboarding.agent.docs')}
                    </Button>
                    {state && !state.installed ? (
                      <Button
                        size="sm"
                        onClick={(event) => {
                          event.stopPropagation()
                          onInstall(id)
                        }}
                      >
                        <Download data-icon="inline-start" />
                        {t('onboarding.agent.install')}
                      </Button>
                    ) : null}
                  </span>
                </div>

                {target === id ? (
                  <div className="onboarding-install-panel" data-onboarding-content>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold">
                        {t('onboarding.agent.installTitle', { agent: targetLabel })}
                      </p>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {t('onboarding.agent.official')}
                      </span>
                    </div>
                    <pre className="mt-3 overflow-x-auto rounded-md border border-border/60 bg-canvas/60 p-3 font-mono text-[11px] text-muted-foreground">
                      {targetState?.installCommand ?? ''}
                    </pre>
                    <p className="mt-2 text-[10px] text-muted-foreground">
                      {t('onboarding.agent.source')}: {AGENT_DOCS[id]}
                    </p>
                    {installResult && !installResult.ok ? (
                      <Alert variant="destructive" className="mt-3">
                        <AlertDescription>
                          {installResult.error ?? t('onboarding.agent.installFailed')}
                        </AlertDescription>
                      </Alert>
                    ) : null}
                    <div className="mt-3 flex justify-end gap-2">
                      <Button variant="outline" size="sm" disabled={installing} onClick={onCopy}>
                        <Copy data-icon="inline-start" />
                        {copied ? t('onboarding.agent.copied') : t('onboarding.agent.copy')}
                      </Button>
                      <Button variant="outline" size="sm" disabled={installing} onClick={onCancel}>
                        {t('onboarding.agent.cancel')}
                      </Button>
                      <Button size="sm" disabled={installing} onClick={onConfirm}>
                        {installing ? (
                          <LoaderCircle data-icon="inline-start" className="animate-spin" />
                        ) : (
                          <Download data-icon="inline-start" />
                        )}
                        {installing
                          ? t('onboarding.agent.installing')
                          : t('onboarding.agent.installAction')}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
        {restartHint ? (
          <Alert className="mt-3">
            <AlertDescription>{t('onboarding.agent.restartHint')}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      <aside className="onboarding-panel p-5" data-onboarding-content>
        <div className="flex items-center justify-between border-b border-border/60 pb-4">
          <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            {t('onboarding.agent.whyTitle')}
          </p>
          <Sparkles className="size-3.5 text-muted-foreground" />
        </div>
        <div className="divide-y divide-border/60">
          {[
            t('onboarding.agent.whySession'),
            t('onboarding.agent.whyTools'),
            t('onboarding.agent.whyControl')
          ].map((item) => (
            <div key={item} className="flex gap-2.5 py-3.5 text-xs leading-relaxed">
              <Check className="mt-0.5 size-3.5 shrink-0 text-chart-2" />
              <span>{item}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 border-t border-border/60 pt-4 text-[11px] leading-relaxed text-muted-foreground">
          {t('onboarding.agent.whyFooter')}
        </p>
      </aside>
    </>
  )
}
