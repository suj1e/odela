import { useTranslation } from 'react-i18next'
import { Check, CircleAlert } from 'lucide-react'
import type { AgentId, AgentState } from '@shared/agents'
import { AGENT_LABELS } from '@shared/agents'

export function OnboardingWelcome({
  agents,
  scanning,
  selected
}: {
  agents: AgentState[]
  scanning: boolean
  selected: AgentId
}): React.JSX.Element {
  const { t } = useTranslation()
  const selectedInstalled = agents.find((agent) => agent.id === selected)?.installed ?? false
  return (
    <>
      <div data-onboarding-content className="max-w-[620px]">
        <p className="mb-5 text-[10px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
          {t('onboarding.welcome.eyebrow')}
        </p>
        <h1 className="max-w-[600px] text-[clamp(2.4rem,5vw,4.4rem)] leading-[0.98] font-semibold tracking-[-0.055em] text-balance">
          {t('onboarding.welcome.title')}
        </h1>
        <p className="mt-6 max-w-[540px] text-[15px] leading-[1.7] text-muted-foreground">
          {t('onboarding.welcome.description')}
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          {[
            t('onboarding.welcome.local'),
            t('onboarding.welcome.keys'),
            t('onboarding.welcome.noAccount')
          ].map((label) => (
            <span
              key={label}
              className="rounded-full border border-border/60 bg-surface/45 px-3 py-1.5 text-[11px] text-muted-foreground backdrop-blur-md"
            >
              {label}
            </span>
          ))}
        </div>
        <div className="mt-8 flex items-center gap-2 text-xs text-muted-foreground">
          {selectedInstalled ? (
            <Check className="size-3.5 text-chart-2" />
          ) : (
            <CircleAlert className="size-3.5 text-chart-3" />
          )}
          {selectedInstalled
            ? t('onboarding.welcome.selected', { agent: AGENT_LABELS[selected] })
            : t('onboarding.welcome.selectedMissing', { agent: AGENT_LABELS[selected] })}
        </div>
      </div>

      <aside className="onboarding-panel p-5" data-onboarding-content>
        <div className="flex items-center justify-between border-b border-border/60 pb-4">
          <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            {t('onboarding.machine.title')}
          </p>
          <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className="size-1.5 rounded-full bg-chart-2" />
            {t('onboarding.machine.live')}
          </span>
        </div>
        <div className="divide-y divide-border/60">
          <StatusRow
            name="OMP"
            detail={
              agents.find((agent) => agent.id === 'omp')?.installed
                ? `${t('onboarding.machine.installed')} · ${agents.find((agent) => agent.id === 'omp')?.version ?? ''}`
                : scanning
                  ? t('onboarding.machine.scanning')
                  : t('onboarding.machine.notInstalled')
            }
            tone={agents.find((agent) => agent.id === 'omp')?.installed ? 'ok' : 'off'}
          />
          <StatusRow
            name="Pi"
            detail={
              agents.find((agent) => agent.id === 'pi')?.installed
                ? `${t('onboarding.machine.installed')} · ${agents.find((agent) => agent.id === 'pi')?.version ?? ''}`
                : scanning
                  ? t('onboarding.machine.scanning')
                  : t('onboarding.machine.notInstalled')
            }
            tone={agents.find((agent) => agent.id === 'pi')?.installed ? 'ok' : 'off'}
          />
        </div>
        <p className="mt-4 border-t border-border/60 pt-4 text-[11px] leading-relaxed text-muted-foreground">
          {t('onboarding.machine.footer')}
        </p>
      </aside>
    </>
  )
}

function StatusRow({
  name,
  detail,
  tone
}: {
  name: string
  detail: string
  tone: 'ok' | 'off'
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3 py-3.5">
      <span
        className={
          tone === 'ok'
            ? 'size-1.5 shrink-0 rounded-full bg-chart-2'
            : 'size-1.5 shrink-0 rounded-full bg-muted-foreground/35'
        }
      />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{name}</p>
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{detail}</p>
      </div>
    </div>
  )
}
