import { useEffect, useState } from 'react'
import {
  Bot,
  Command,
  Folder,
  GitCompare,
  Globe2,
  MessageSquare,
  PanelRight,
  Plus,
  Search,
  Settings2,
  Sparkles,
  TerminalSquare
} from 'lucide-react'
import type { AppStatus, SessionSummary } from '@shared/ipc'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { TooltipProvider } from '@/components/ui/tooltip'
import { BrowserPane } from '@/features/browser/BrowserPane'
import { SessionView } from '@/features/chat/SessionView'
import { FilesPane } from '@/features/files/FilesPane'
import { ChangesPane } from '@/features/files/ChangesPane'
import { isOnboarded, OnboardingDialog } from '@/features/onboarding/OnboardingDialog'
import { SettingsDialog } from '@/features/settings/SettingsDialog'
import { SpacesList } from '@/features/spaces/SpacesList'
import { SubagentsPane } from '@/features/subagents/SubagentsPane'
import { TerminalPane } from '@/features/terminal/TerminalPane'

const initialStatus: AppStatus = { core: 'connecting', version: '0.1.0' }

const navigation = [
  { label: '聊天', icon: MessageSquare, active: true },
  { label: '文件', icon: Folder },
  { label: '浏览器', icon: Globe2 },
  { label: '终端', icon: TerminalSquare }
]

export function App(): React.JSX.Element {
  const [status, setStatus] = useState<AppStatus>(initialStatus)
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null)
  const [rightOpen, setRightOpen] = useState(true)
  const [rightTab, setRightTab] = useState<
    'browser' | 'files' | 'changes' | 'terminal' | 'subagents'
  >(
    'browser'
  )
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

  return (
    <TooltipProvider>
      <main
        className={`grid h-full ${
          rightOpen
            ? 'grid-cols-[232px_minmax(0,1fr)_420px]'
            : 'grid-cols-[232px_minmax(0,1fr)]'
        } bg-background text-foreground`}
      >
        <aside className="flex min-h-0 flex-col border-r border-border bg-sidebar">
          <div className="flex items-center gap-2 px-4 pt-4 pb-3 text-sm font-semibold tracking-tight">
            <span className="size-2 rounded-full bg-emerald-400" />
            odela
            <Badge variant="secondary" className="ml-auto text-[10px]">
              local
            </Badge>
          </div>

          <div className="px-3">
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-full justify-start gap-2 text-muted-foreground"
            >
              <Search className="size-3.5" />
              搜索
              <Kbd className="ml-auto">⌘K</Kbd>
            </Button>
          </div>

          <nav className="mt-3 grid gap-0.5 px-2" aria-label="主导航">
            {navigation.map(({ label, icon: Icon, active }) => (
              <Button
                key={label}
                variant={active ? 'secondary' : 'ghost'}
                size="sm"
                className="h-8 justify-start gap-2 px-2 text-sm"
              >
                <Icon className="size-3.5" />
                {label}
              </Button>
            ))}
          </nav>

          <div className="mt-4 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            <SpacesList
              sessions={sessions}
              selectedSessionId={activeSession?.id ?? null}
              onSelectSession={(_space, session) => setActiveSession(session)}
            />
          </div>

          <div className="mt-2 flex items-center justify-between px-4 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            <span>Sessions</span>
            <Badge variant="outline" className="text-[10px]">
              {sessions.length}
            </Badge>
          </div>
          <div className="mt-1 max-h-48 overflow-y-auto px-2 pb-2">
            {sessions
              .slice()
              .reverse()
              .map((session) => (
                <Button
                  key={session.id}
                  variant={activeSession?.id === session.id ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-auto w-full justify-start gap-2 px-2 py-1.5 text-left"
                  onClick={() => setActiveSession(session)}
                >
                  <MessageSquare className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs">
                      {session.title || session.cwd}
                    </span>
                    <span className="block truncate text-[10px] font-normal text-muted-foreground">
                      {session.harnessId} · {session.status}
                    </span>
                  </span>
                </Button>
              ))}
            {sessions.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">No sessions yet.</p>
            ) : null}
          </div>

          <div className="border-t border-border p-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-full justify-start gap-2 px-2"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings2 className="size-3.5" />
              设置
            </Button>
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-6">
            <div className="min-w-0">
              <p className="text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
                {activeSession?.harnessId ?? 'Local workspace'}
              </p>
              <h1 className="truncate text-sm font-semibold tracking-tight">
                {activeSession?.title || activeSession?.cwd || 'odela'}
              </h1>
            </div>
            <Badge
              variant={status.core === 'connected' ? 'default' : 'secondary'}
              className="ml-auto"
            >
              core: {status.core}
            </Badge>
            <Button
              variant={rightOpen ? 'secondary' : 'ghost'}
              size="icon-sm"
              aria-label="切换右栏"
              onClick={() => setRightOpen((open) => !open)}
            >
              <PanelRight className="size-4" />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="命令面板">
              <Command className="size-4" />
            </Button>
          </header>

          {activeSession ? (
            <SessionView key={activeSession.id} session={activeSession} />
          ) : (
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <div className="max-w-sm text-center">
                <Sparkles className="mx-auto mb-3 size-5 text-muted-foreground" />
                <p className="text-sm font-medium">选择一个会话</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  左侧会显示 core 持有的会话；没有会话时先启动一次 agent。
                </p>
              </div>
            </div>
          )}
        </section>

        {rightOpen ? (
          <aside className="flex min-h-0 min-w-0 flex-col border-l border-border bg-background">
            <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border px-2">
              {[
                { id: 'browser' as const, label: 'Browser', icon: Globe2 },
                { id: 'files' as const, label: 'Files', icon: Folder },
                { id: 'changes' as const, label: 'Changes', icon: GitCompare },
                { id: 'terminal' as const, label: 'Terminal', icon: TerminalSquare },
                { id: 'subagents' as const, label: 'Agents', icon: Bot }
              ].map(({ id, label, icon: Icon }) => (
                <Button
                  key={id}
                  variant={rightTab === id ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-7 gap-1.5 px-2 text-xs"
                  onClick={() => setRightTab(id)}
                >
                  <Icon className="size-3.5" />
                  {label}
                </Button>
              ))}
              <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="新标签">
                <Plus className="size-3.5" />
              </Button>
            </div>
            <div className="relative min-h-0 flex-1">
              <div className={rightTab === 'browser' ? 'h-full' : 'hidden'}>
                <BrowserPane active={rightTab === 'browser'} />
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
    </TooltipProvider>
  )
}
