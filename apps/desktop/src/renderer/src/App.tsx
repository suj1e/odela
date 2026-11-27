import { useEffect, useState } from 'react'
import {
  Bot,
  Folder,
  GitCompare,
  Globe2,
  MoreHorizontal,
  PanelRight,
  Settings2,
  Sparkles,
  TerminalSquare,
  X
} from 'lucide-react'
import type { AppStatus, SessionSummary } from '@shared/ipc'
import type { WorkspaceSnapshot } from '@shared/protocol'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { BrowserPane } from '@/features/browser/BrowserPane'
import { SessionView } from '@/features/chat/SessionView'
import { FilesPane } from '@/features/files/FilesPane'
import { ChangesPane } from '@/features/files/ChangesPane'
import { isOnboarded, OnboardingDialog } from '@/features/onboarding/OnboardingDialog'
import { SettingsDialog } from '@/features/settings/SettingsDialog'
import { Sidebar } from '@/features/sidebar/Sidebar'
import { SubagentsPane } from '@/features/subagents/SubagentsPane'
import { TerminalPane } from '@/features/terminal/TerminalPane'

const initialStatus: AppStatus = { core: 'connecting', version: '0.1.0' }
type ContextUsage = NonNullable<WorkspaceSnapshot['state']>['contextUsage']
type RightTab = 'changes' | 'browser' | 'files' | 'terminal' | 'subagents'

const RIGHT_TABS: Array<{
  id: RightTab
  label: string
  icon: typeof GitCompare
  shortcut: string
}> = [
  { id: 'changes', label: 'Changes', icon: GitCompare, shortcut: '⌘⇧D' },
  { id: 'browser', label: 'Browser', icon: Globe2, shortcut: '⌘⇧B' },
  { id: 'files', label: 'Files', icon: Folder, shortcut: '⌘⇧F' },
  { id: 'terminal', label: 'Terminal', icon: TerminalSquare, shortcut: '⌘J' },
  { id: 'subagents', label: 'Agents', icon: Bot, shortcut: '⌘⇧A' }
]

export function App(): React.JSX.Element {
  const [status, setStatus] = useState<AppStatus>(initialStatus)
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null)
  const [contextUsage, setContextUsage] = useState<ContextUsage>(undefined)
  const [rightOpen, setRightOpen] = useState(true)
  const [rightTab, setRightTab] = useState<RightTab>('files')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(() => !isOnboarded())

  useEffect(() => {
    void window.odela.app.getStatus().then(setStatus)
    return window.odela.app.onStatus(setStatus)
  }, [])

  useEffect(() => {
    if (status.core !== 'connected') return
    let cancelled = false
    void window.odela.core
      .listSessions()
      .then((next) => {
        if (cancelled) return
        setSessions(next)
        setActiveSession((current) => {
          if (current) return current
          let best: SessionSummary | null = null
          for (const session of next) {
            if (!best || session.lastSeq > best.lastSeq) best = session
          }
          return best ?? next.at(-1) ?? null
        })
      })
      .catch((error: unknown) => {
        console.error('list sessions failed', error)
      })
    return () => {
      cancelled = true
    }
  }, [status.core])

  useEffect(() => {
    const offOpen = window.odela.pane.onOpen((event) => {
      if (event.pane === 'chat') return
      setRightOpen(true)
      setRightTab(event.pane)
    })
    const offClose = window.odela.pane.onClose((event) => {
      if (event.pane === 'chat') return
      setRightOpen(false)
    })
    return () => {
      offOpen()
      offClose()
    }
  }, [])

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (key === '\\') {
        event.preventDefault()
        setRightOpen((open) => !open)
        return
      }
      if (key === 'j') {
        event.preventDefault()
        setRightOpen(true)
        setRightTab('terminal')
        return
      }
      if (!event.shiftKey) return
      const next = RIGHT_TABS.find((tab) => tab.shortcut.endsWith(key.toUpperCase()))
      if (next) {
        event.preventDefault()
        setRightOpen(true)
        setRightTab(next.id)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    setContextUsage(undefined)
  }, [activeSession?.id])

  const statusTone =
    activeSession?.status === 'running'
      ? 'bg-emerald-600'
      : activeSession?.status === 'failed'
        ? 'bg-red-500'
        : activeSession?.status === 'disconnected'
          ? 'bg-amber-500'
          : 'bg-stone-400'

  return (
    <TooltipProvider>
      <div className="flex h-full flex-col overflow-hidden bg-[#e9e7df] text-[#25231e]">
        <div className="h-9 shrink-0 [-webkit-app-region:drag]" />
        <main
          className={`grid min-h-0 flex-1 gap-2 px-2 pb-2 ${
            rightOpen
              ? 'grid-cols-[300px_minmax(0,1fr)_400px]'
              : 'grid-cols-[300px_minmax(0,1fr)]'
          }`}
        >
          <Sidebar
            sessions={sessions}
            activeSessionId={activeSession?.id ?? null}
            onSelectSession={setActiveSession}
            onSettings={() => setSettingsOpen(true)}
          />

          <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-[#dedbd0] bg-[#fbfaf6] shadow-[0_1px_2px_rgba(40,37,30,0.04)]">
            <header className="flex h-12 shrink-0 items-center gap-3 border-b border-[#e6e2d7] px-5">
              <span className={`size-1.5 shrink-0 rounded-full ${statusTone}`} />
              <div className="min-w-0">
                <h1 className="truncate text-[14px] leading-5 font-semibold tracking-[-0.01em]">
                  {activeSession?.title || activeSession?.cwd || 'odela'}
                </h1>
                <p className="truncate text-[10px] text-[#9b978d]">
                  {activeSession
                    ? `${projectName(activeSession.cwd)} / ${activeSession.harnessId} · ${activeSession.model ?? activeSession.status}`
                    : 'local workspace'}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-1.5">
                {contextUsage ? (
                  <div className="hidden items-center gap-2 rounded-full border border-[#e3dfd4] px-2.5 py-1 text-[10px] text-[#8a867c] md:flex">
                    <span>上下文 {Math.round(contextUsage.percent)}%</span>
                    <span className="h-1 w-8 overflow-hidden rounded-full bg-[#e6e2d7]">
                      <span
                        className="block h-full rounded-full bg-[#8f8a7f]"
                        style={{ width: `${Math.min(100, contextUsage.percent)}%` }}
                      />
                    </span>
                  </div>
                ) : null}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="切换右栏"
                  onClick={() => setRightOpen((open) => !open)}
                >
                  <PanelRight className="size-4" />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label="更多">
                  <MoreHorizontal className="size-4" />
                </Button>
              </div>
            </header>

            {activeSession ? (
              <SessionView
                key={activeSession.id}
                session={activeSession}
                onContext={setContextUsage}
              />
            ) : (
              <div className="flex min-h-0 flex-1 items-center justify-center">
                <div className="max-w-sm text-center">
                  <Sparkles className="mx-auto mb-3 size-5 text-[#a39e93]" />
                  <p className="text-sm font-medium">选择一个 session</p>
                  <p className="mt-1 text-xs text-[#918d83]">
                    左侧按项目或 agent 分组；右侧面板可用快捷键切换。
                  </p>
                </div>
              </div>
            )}
          </section>

          {rightOpen ? (
            <aside className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-[#dedbd0] bg-[#faf9f4] shadow-[0_1px_2px_rgba(40,37,30,0.04)]">
              <div className="flex h-10 shrink-0 items-center gap-0.5 border-b border-[#e6e2d7] px-1.5">
                {RIGHT_TABS.map(({ id, label, icon: Icon, shortcut }) => (
                  <Button
                    key={id}
                    variant={rightTab === id ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-7 gap-1.5 px-1.5 text-[10px] text-[#6d685e] data-[active=true]:bg-[#eceae2]"
                    data-active={rightTab === id}
                    title={`${label} (${shortcut})`}
                    onClick={() => setRightTab(id)}
                  >
                    <Icon className="size-3.5" />
                    {rightTab === id ? label : null}
                  </Button>
                ))}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="ml-auto text-[#8a867c]"
                  aria-label="关闭右栏"
                  onClick={() => setRightOpen(false)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
              <div className="relative min-h-0 flex-1">
                <div className={rightTab === 'browser' ? 'h-full' : 'hidden'}>
                  <BrowserPane
                    active={rightTab === 'browser'}
                    suspended={settingsOpen || onboardingOpen}
                  />
                </div>
                <div className={rightTab === 'files' ? 'h-full' : 'hidden'}>
                  <FilesPane root={activeSession?.cwd ?? ''} />
                </div>
                <div className={rightTab === 'changes' ? 'h-full' : 'hidden'}>
                  <ChangesPane root={activeSession?.cwd ?? ''} />
                </div>
                <div className={rightTab === 'terminal' ? 'h-full' : 'hidden'}>
                  <TerminalPane root={activeSession?.cwd ?? ''} active={rightTab === 'terminal'} />
                </div>
                <div className={rightTab === 'subagents' ? 'h-full' : 'hidden'}>
                  <SubagentsPane sessionId={activeSession?.id ?? ''} />
                </div>
              </div>
            </aside>
          ) : null}
        </main>

        <SettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          version={status.version}
        />
        {onboardingOpen ? <OnboardingDialog onDone={() => setOnboardingOpen(false)} /> : null}
      </div>
    </TooltipProvider>
  )
}

function projectName(cwd: string): string {
  return cwd.split('/').filter(Boolean).pop() ?? cwd
}
