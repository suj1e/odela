import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import {
  AGENT_DOCS,
  AGENT_LABELS,
  type AgentId,
  type AgentInstallResult,
  type AgentState
} from '@shared/agents'
import odelaIcon from '@/assets/odela-icon.png'
import { Button } from '@/components/ui/button'
import { cn } from 'cn'
import { useSettings } from '@/features/settings/SettingsContext'
import { useFullscreen } from '@/features/shell/useFullscreen'
import { OnboardingOcean } from './OnboardingOcean'
import { OnboardingWelcome as Welcome } from './OnboardingWelcome'
import { OnboardingChooseAgent as ChooseAgent } from './OnboardingChooseAgent'

const ONBOARDED_KEY = 'odela.onboarded'
const AGENTS: AgentId[] = ['pi']

export function isOnboarded(): boolean {
  return localStorage.getItem(ONBOARDED_KEY) === '1'
}

function markOnboarded(): void {
  localStorage.setItem(ONBOARDED_KEY, '1')
}

export function OnboardingFlow({ onDone }: { onDone: () => void }): React.JSX.Element {
  const { t } = useTranslation()
  const { set } = useSettings()
  const [step, setStep] = useState(0)
  const [agents, setAgents] = useState<AgentState[]>([])
  const [scanning, setScanning] = useState(true)
  const [selected, setSelected] = useState<AgentId>('pi')
  const [target, setTarget] = useState<AgentId | null>(null)
  const [installing, setInstalling] = useState(false)
  const [installResult, setInstallResult] = useState<AgentInstallResult | null>(null)
  const [copied, setCopied] = useState(false)
  const [restartHint, setRestartHint] = useState(false)

  async function scan(): Promise<void> {
    setScanning(true)
    try {
      setAgents(await window.odela.agents.scan())
    } catch {
      // The status panel still shows what is known; the Agents page can retry.
    } finally {
      setScanning(false)
    }
  }

  useEffect(() => {
    void scan()
  }, [])

  function finish(): void {
    set('harness', 'pi')
    markOnboarded()
    onDone()
  }

  function skip(): void {
    markOnboarded()
    onDone()
  }

  async function install(): Promise<void> {
    if (!target) return
    setInstalling(true)
    setInstallResult(null)
    try {
      const result = await window.odela.agents.install(target)
      setInstallResult(result)
      if (result.ok) {
        setSelected(target)
        setTarget(null)
        setRestartHint(Boolean(result.restartRequired))
        await scan()
      }
    } catch (error) {
      setInstallResult({
        id: target,
        ok: false,
        output: '',
        error: error instanceof Error ? error.message : t('onboarding.agent.installFailed')
      })
    } finally {
      setInstalling(false)
    }
  }

  const targetState = target ? agents.find((agent) => agent.id === target) : undefined
  const targetLabel = target ? AGENT_LABELS[target] : ''
  const selectedState = agents.find((agent) => agent.id === selected)
  const selectedInstalled = selectedState?.installed ?? false
  const anyInstalled = agents.some((agent) => agent.installed)
  const stepNumber = String(step + 1).padStart(2, '0')
  const isMac = window.odela.platform === 'darwin'
  const isWindows = window.odela.platform === 'win32'
  const fullscreen = useFullscreen()

  return (
    <div className="onboarding-shell relative flex h-full min-h-0 flex-col overflow-hidden">
      <OnboardingOcean />
      <div className="onboarding-veil" />
      <header
        className={cn(
          'relative z-10 flex h-11 shrink-0 items-center justify-between gap-4 border-b border-border/40 [-webkit-app-region:drag]',
          isMac
            ? fullscreen
              ? 'pl-6 pr-6 md:pr-10'
              : 'pl-[88px] pr-6 md:pr-10'
            : isWindows
              ? fullscreen
                ? 'pl-6 pr-6 md:pl-10'
                : 'pl-6 pr-[150px] md:pl-10'
              : 'pl-6 pr-6 md:pl-10 md:pr-10'
        )}
        data-onboarding-content
        onDoubleClick={() => {
          if (!fullscreen) void window.odela.app.toggleMaximize()
        }}
      >
        <div className="flex items-center gap-2.5">
          <img src={odelaIcon} alt="" className="size-7 rounded-lg" draggable={false} />
          <span className="text-sm font-semibold tracking-tight">odela</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground">
            {t('onboarding.step', { current: stepNumber, total: '02' })}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="[-webkit-app-region:no-drag]"
            onClick={skip}
          >
            {t('onboarding.skip')}
          </Button>
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-8 md:px-10">
        <div className="grid w-full max-w-[1180px] grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)] lg:gap-20">
          {step === 0 ? (
            <Welcome agents={agents} scanning={scanning} selected={selected} />
          ) : (
            <ChooseAgent
              agents={agents}
              scanning={scanning}
              selected={selected}
              target={target}
              targetState={targetState}
              targetLabel={targetLabel}
              installing={installing}
              installResult={installResult}
              restartHint={restartHint}
              copied={copied}
              onSelect={setSelected}
              onInstall={(id) => {
                setCopied(false)
                setInstallResult(null)
                setTarget(id)
              }}
              onCancel={() => {
                setTarget(null)
                setInstallResult(null)
              }}
              onConfirm={() => void install()}
              onCopy={() => {
                if (!targetState) return
                void navigator.clipboard
                  .writeText(targetState.installCommand)
                  .then(() => setCopied(true))
                  .catch(() => undefined)
              }}
              onDocs={(id) => void window.odela.files.openExternal(AGENT_DOCS[id])}
            />
          )}
        </div>
      </main>

      <footer
        className="relative z-10 flex h-[76px] shrink-0 items-center justify-between gap-4 border-t border-border/40 px-6 md:px-10"
        data-onboarding-content
      >
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {[0, 1].map((index) => (
            <span
              key={index}
              className={
                index <= step
                  ? 'h-0.5 w-5 rounded-full bg-foreground'
                  : 'h-0.5 w-5 rounded-full bg-border'
              }
            />
          ))}
        </div>
        <div className="flex items-center gap-2">
          {step > 0 ? (
            <Button variant="ghost" size="sm" onClick={() => setStep(0)}>
              <ArrowLeft data-icon="inline-start" />
              {t('onboarding.back')}
            </Button>
          ) : null}
          {step === 0 ? (
            <Button size="sm" onClick={() => setStep(1)}>
              {t('onboarding.continue')}
              <ArrowRight data-icon="inline-end" />
            </Button>
          ) : (
            <Button size="sm" onClick={finish}>
              {t('onboarding.open')}
              <ArrowRight data-icon="inline-end" />
            </Button>
          )}
        </div>
      </footer>

      {step === 1 && !selectedInstalled ? (
        <p className="pointer-events-none absolute bottom-[88px] left-1/2 z-10 w-[min(90vw,680px)] -translate-x-1/2 text-center text-[11px] text-muted-foreground">
          {anyInstalled
            ? t('onboarding.agent.selectedMissing', { agent: AGENT_LABELS[selected] })
            : t('onboarding.agent.noAgentHint')}
        </p>
      ) : null}
    </div>
  )
}
