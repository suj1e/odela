import { useCallback, useEffect, useState } from 'react'
import { PanelLeft, PanelRight, Sparkles } from 'lucide-react'
import type { AppStatus, SessionSummary } from '@shared/ipc'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { SessionView } from '@/features/chat/SessionView'
import { isOnboarded, OnboardingDialog } from '@/features/onboarding/OnboardingDialog'
import { SettingsDialog } from '@/features/settings/SettingsDialog'
import { SidePanel, RIGHT_TABS, type RightTab } from '@/features/side-panel/SidePanel'
import { Sidebar } from '@/features/sidebar/Sidebar'

const initialStatus: AppStatus = { core: 'connecting', version: '0.1.0' }

export function App(): React.JSX.Element {
  const [status, setStatus] = useState<AppStatus>(initialStatus)
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth >= 1180)
  const [rightTabs, setRightTabs] = useState<RightTab[]>(['files'])
  const [rightTab, setRightTab] = useState<RightTab | null>('files')
  const [maximized, setMaximized] = useState(false)
  const [sheet, setSheet] = useState(() => window.innerWidth < 960)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(() => !isOnboarded())

  const openRightTab = useCallback((id: RightTab) => {
    setRightTabs((tabs) => (tabs.includes(id) ? tabs : [...tabs, id]))
    setRightTab(id)
    setRightOpen(true)
  }, [])

  const closeRightTab = useCallback(
    (id: RightTab) => {
      const index = rightTabs.indexOf(id)
      const next = rightTabs.filter((tab) => tab !== id)
      setRightTabs(next)
      if (rightTab !== id) return
      setRightTab(next[Math.min(index, next.length - 1)] ?? null)
    },
    [rightTabs, rightTab]
  )

  const closeOtherTabs = useCallback(() => {
    if (rightTab) setRightTabs([rightTab])
  }, [rightTab])

  const closeAllTabs = useCallback(() => {
    setRightTabs([])
    setRightTab(null)
  }, [])

  const hideRightPanel = useCallback(() => {
    setRightOpen(false)
    setMaximized(false)
  }, [])

  const toggleMaximize = useCallback(() => setMaximized((value) => !value), [])

  const toggleRightPanel = useCallback(() => {
    if (rightOpen) {
      hideRightPanel()
      return
    }
    setRightOpen(true)
    if (!rightTab || !rightTabs.includes(rightTab)) setRightTab(rightTabs[0] ?? null)
  }, [hideRightPanel, rightOpen, rightTab, rightTabs])

  useEffect(() => {
    void window.odela.app.getStatus().then(setStatus)
    return window.odela.app.onStatus(setStatus)
  }, [])

  useEffect(() => {
    if (!rightOpen) setMaximized(false)
  }, [rightOpen])

  useEffect(() => {
    const onResize = (): void => setSheet(window.innerWidth < 960)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (sheet) setMaximized(false)
  }, [sheet])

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
      openRightTab(event.pane)
    })
    const offClose = window.odela.pane.onClose((event) => {
      if (event.pane === 'chat') return
      hideRightPanel()
    })
    return () => {
      offOpen()
      offClose()
    }
  }, [hideRightPanel, openRightTab])

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (key === '\\') {
        event.preventDefault()
        toggleRightPanel()
        return
      }
      if (key === 'j') {
        event.preventDefault()
        openRightTab('terminal')
        return
      }
      if (!event.shiftKey) return
      const next = RIGHT_TABS.find((tab) => tab.shortcut.endsWith(key.toUpperCase()))
      if (next) {
        event.preventDefault()
        openRightTab(next.id)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [openRightTab, toggleRightPanel])

  return (
    <TooltipProvider>
      <div className="flex h-full flex-col overflow-hidden bg-[#e9e7df] text-[#25231e]">
        <div className="h-9 shrink-0 [-webkit-app-region:drag]" />
        <main className="flex min-h-0 flex-1 overflow-hidden border-t border-[#dedbd0] bg-[#fbfaf6]">
          <div className={!maximized && sidebarOpen ? 'contents' : 'hidden'}>
            <Sidebar
              sessions={sessions}
              activeSessionId={activeSession?.id ?? null}
              onSelectSession={setActiveSession}
              onSettings={() => setSettingsOpen(true)}
            />
          </div>

          {maximized ? (
            <SidePanel
              open={rightOpen}
              sheet={false}
              tabs={rightTabs}
              activeTab={rightTab}
              maximized
              browserSuspended={settingsOpen || onboardingOpen}
              cwd={activeSession?.cwd ?? ''}
              sessionId={activeSession?.id ?? ''}
              onOpenTab={openRightTab}
              onSelectTab={setRightTab}
              onCloseTab={closeRightTab}
              onCloseOtherTabs={closeOtherTabs}
              onCloseAllTabs={closeAllTabs}
              onHide={hideRightPanel}
              onToggleMaximize={toggleMaximize}
              onReorderTabs={setRightTabs}
            />
          ) : (
            <>
              <ResizablePanelGroup
                orientation="horizontal"
                className="min-h-0 min-w-0 flex-1"
              >
                <ResizablePanel id="chat" minSize={320}>
                  <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[#fbfaf6]">
                    <header className="relative flex h-12 shrink-0 items-center border-b border-[#e6e2d7] px-3">
                      <div className="flex min-w-0 items-center">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={sidebarOpen ? '收起左侧栏' : '展开左侧栏'}
                          aria-pressed={sidebarOpen}
                          title={sidebarOpen ? '收起左侧栏' : '展开左侧栏'}
                          onClick={() => setSidebarOpen((open) => !open)}
                        >
                          <PanelLeft className="size-4" />
                        </Button>
                      </div>

                      <div className="pointer-events-none absolute top-1/2 left-1/2 flex w-[min(60%,34rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center">
                        <h1 className="max-w-full truncate text-[14px] leading-5 font-semibold tracking-[-0.01em]">
                          {activeSession?.title || activeSession?.cwd || 'odela'}
                        </h1>
                        <p className="max-w-full truncate text-[10px] text-[#9b978d]">
                          {activeSession
                            ? `${projectName(activeSession.cwd)} / ${activeSession.harnessId} · ${activeSession.model ?? activeSession.status}`
                            : 'local workspace'}
                        </p>
                      </div>

                      <div className="ml-auto flex items-center">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="切换右栏"
                          aria-pressed={rightOpen}
                          onClick={toggleRightPanel}
                        >
                          <PanelRight className="size-4" />
                        </Button>
                      </div>
                    </header>

                    {activeSession ? (
                      <SessionView key={activeSession.id} session={activeSession} />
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
                </ResizablePanel>

                {rightOpen && !sheet ? (
                  <>
                    <ResizableHandle />
                    <ResizablePanel
                      id="right"
                      defaultSize="55"
                      minSize={360}
                      maxSize="70"
                    >
                      <SidePanel
                        open={rightOpen}
                        sheet={false}
                        tabs={rightTabs}
                        activeTab={rightTab}
                        maximized={false}
                        browserSuspended={settingsOpen || onboardingOpen}
                        cwd={activeSession?.cwd ?? ''}
                        sessionId={activeSession?.id ?? ''}
                        onOpenTab={openRightTab}
                        onSelectTab={setRightTab}
                        onCloseTab={closeRightTab}
                        onCloseOtherTabs={closeOtherTabs}
                        onCloseAllTabs={closeAllTabs}
                        onHide={hideRightPanel}
                        onToggleMaximize={toggleMaximize}
                        onReorderTabs={setRightTabs}
                      />
                    </ResizablePanel>
                  </>
                ) : null}
              </ResizablePanelGroup>

              {rightOpen && sheet ? (
                <SidePanel
                  open={rightOpen}
                  sheet
                  tabs={rightTabs}
                  activeTab={rightTab}
                  maximized={false}
                  browserSuspended={settingsOpen || onboardingOpen}
                  cwd={activeSession?.cwd ?? ''}
                  sessionId={activeSession?.id ?? ''}
                  onOpenTab={openRightTab}
                  onSelectTab={setRightTab}
                  onCloseTab={closeRightTab}
                  onCloseOtherTabs={closeOtherTabs}
                  onCloseAllTabs={closeAllTabs}
                  onHide={hideRightPanel}
                  onToggleMaximize={toggleMaximize}
                  onReorderTabs={setRightTabs}
                />
              ) : null}
            </>
          )}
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
