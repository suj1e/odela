import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelLeft, PanelRight } from 'lucide-react'
import type { AppStatus, SessionSummary } from '@shared/ipc'
import type { WorkspaceSnapshot } from '@shared/protocol'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AppToaster } from '@/features/shell/AppToaster'
import { Hint } from '@/features/hints/Hint'
import { WindowTitleBar } from '@/features/shell/WindowTitleBar'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { SessionInspectDialog } from '@/features/session/SessionInspectDialog'
import { NewSessionDialog } from '@/features/session/NewSessionDialog'
import { RenameSessionDialog } from '@/features/session/RenameSessionDialog'
import { RemoveSessionDialog } from '@/features/session/RemoveSessionDialog'
import { RemoveProjectDialog } from '@/features/sidebar/RemoveProjectDialog'
import { SessionView } from '@/features/chat/SessionView'
import { EmptyWorkspace } from '@/features/session/EmptyWorkspace'
import { isOnboarded, OnboardingFlow } from '@/features/onboarding/OnboardingFlow'
import { SettingsDialog } from '@/features/settings/SettingsDialog'
import { useSettings } from '@/features/settings/SettingsContext'
import { UpdateDialog } from '@/features/updater/UpdateDialog'
import { useUpdater } from '@/features/updater/useUpdater'
import { SidePanel, RIGHT_TABS, type RightTab } from '@/features/side-panel/SidePanel'
import { useSidePanelTabs } from '@/features/side-panel/useSidePanelTabs'
import { usePaneEvents } from '@/features/side-panel/usePaneEvents'
import { useFileOpenRequest } from '@/features/files/useFileOpenRequest'
import { useRightDockLayout } from '@/features/side-panel/useRightDockLayout'
import { Sidebar } from '@/features/sidebar/Sidebar'
import { acknowledgeSeen, useSessionEvents } from '@/features/session/useSessionEvents'
import { useNotificationClick } from '@/features/session/useNotificationClick'
import { projectName } from '@/lib/project-name'
import { usePluginHost } from '@/plugins/PluginProvider'
import { useOpenFileInTab } from '@/features/tabs/useOpenFileInTab'

const initialStatus: AppStatus = { core: 'connecting', version: '0.1.0' }

export function App(): React.JSX.Element {
  const { t } = useTranslation()
  const { settings } = useSettings()
  const sidebarIsland = settings.sidebarIsland
  const [status, setStatus] = useState<AppStatus>(initialStatus)
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(false)
  const {
    sidebarPanelRef,
    chatPanelRef,
    rightPanelRef,
    rightMaximized,
    toggleRightMaximized,
    hideRightPanel
  } = useRightDockLayout(rightOpen, setRightOpen)
  const {
    tabs: rightTabs,
    activeTab: rightTab,
    setTabs: setRightTabs,
    setActiveTab: setRightTab,
    openTab: openRightTab,
    openPluginTab,
    focusOrOpenTab,
    newTab: createNewTab,
    closeTab: closeRightTab
  } = useSidePanelTabs({ rightOpen, setRightOpen, hideRightPanel })
  const { host } = usePluginHost()
  const openResolvedFile = useOpenFileInTab(host, openPluginTab)
  const { openFile } = useFileOpenRequest(activeSession?.cwd, openResolvedFile)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(() => !isOnboarded())
  const [sessionRevision, setSessionRevision] = useState(0)
  const [renameOpen, setRenameOpen] = useState(false)
  const [inspectOpen, setInspectOpen] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [removeTarget, setRemoveTarget] = useState<SessionSummary | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [removeProject, setRemoveProject] = useState<string | null>(null)
  const [removeProjectOpen, setRemoveProjectOpen] = useState(false)
  const [newSessionOpen, setNewSessionOpen] = useState(false)
  const [newSessionCwd, setNewSessionCwd] = useState('')
  const [capabilities, setCapabilities] = useState<WorkspaceSnapshot['capabilities'] | null>(null)
  const updater = useUpdater()
  const [runtime, setRuntime] = useState<WorkspaceSnapshot['state'] | null>(null)

  useSessionEvents({ sessions, setSessions, setActiveSession })

  async function renameSession(): Promise<void> {
    if (!activeSession || !renameValue.trim()) return
    try {
      await window.odela.core.rename(activeSession.id, renameValue.trim())
      setRenameOpen(false)
      await refreshSessions()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('shell.toast.renameFailed'))
    }
  }

  async function removeSession(): Promise<void> {
    if (!removeTarget) return
    try {
      const removedId = removeTarget.id
      const remaining = sessions.filter((session) => session.id !== removedId)
      await window.odela.core.deleteSession(removedId)
      setRemoveOpen(false)
      setRemoveTarget(null)
      if (activeSession?.id === removedId) setActiveSession(remaining[0] ?? null)
      setSessions(remaining)
      await refreshSessions()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('shell.toast.removeFailed'))
    }
  }

  async function removeProjectFolder(): Promise<void> {
    if (!removeProject) return
    const targets = sessions.filter((session) => session.cwd === removeProject)
    try {
      await Promise.all(targets.map((session) => window.odela.core.deleteSession(session.id)))
      if (activeSession && activeSession.cwd === removeProject) setActiveSession(null)
      setRemoveProjectOpen(false)
      setRemoveProject(null)
      await refreshSessions()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('shell.toast.removeFolderFailed'))
    }
  }

  async function compactSession(): Promise<void> {
    if (!activeSession) return
    try {
      await window.odela.core.compact(activeSession.id)
      await refreshSessions()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('shell.toast.compactFailed'))
    }
  }

  useEffect(() => {
    if (!activeSession) {
      setCapabilities(null)
      return
    }
    let active = true
    void window.odela.core
      .snapshot(activeSession.id)
      .then((snapshot) => {
        if (active) {
          setCapabilities(snapshot.capabilities ?? null)
          setRuntime(snapshot.state ?? null)
        }
      })
      .catch(() => {
        if (active) {
          setCapabilities(null)
          setRuntime(null)
        }
      })
    return () => {
      active = false
    }
  }, [activeSession?.id])

  const allowedTabs = RIGHT_TABS.filter((tab) => {
    if (!capabilities) return true
    if (tab.id === 'goal') return capabilities.goals
    if (tab.id === 'recap') return capabilities.btw
    if (tab.id === 'history') return capabilities.sessionTree
    return true
  }).map((tab) => tab.id)

  useEffect(() => {
    if (!capabilities) return
    const allowed = new Set(allowedTabs)
    setRightTabs((current) =>
      current.filter((tab) => tab.kind === 'new' || allowed.has(tab.kind))
    )
  }, [capabilities])

  const refreshSessions = useCallback(async (): Promise<void> => {
    const next = await window.odela.core.listSessions()
    setSessions(next)
    setActiveSession((current) =>
      current ? (next.find((session) => session.id === current.id) ?? current) : current
    )
    setSessionRevision((value) => value + 1)
  }, [])

  // Explicitly selecting a session is the only place that acknowledges its
  // finished result. Startup auto-select and snapshot loads never send seen.
  const selectSession = useCallback((session: SessionSummary): void => {
    setActiveSession(session)
    acknowledgeSeen(session, setSessions, setActiveSession)
  }, [])

  useNotificationClick(sessions, selectSession, setSessions)

  const toggleRightPanel = useCallback(() => {
    if (rightOpen) {
      hideRightPanel()
      return
    }
    if (rightTabs.length === 0) {
      createNewTab()
      return
    }
    setRightOpen(true)
    if (!rightTab || !rightTabs.some((tab) => tab.key === rightTab)) {
      setRightTab(rightTabs[0]?.key ?? null)
    }
  }, [createNewTab, hideRightPanel, rightOpen, rightTab, rightTabs])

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

  usePaneEvents({ focusOrOpenTab, openFile, hideRightPanel })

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
  if (onboardingOpen) return <OnboardingFlow onDone={() => setOnboardingOpen(false)} />
  return (
    <TooltipProvider>
      <div className="flex h-full flex-col overflow-hidden bg-background text-foreground">
        <WindowTitleBar onOpenSettings={() => setSettingsOpen(true)} onNewSession={() => { setNewSessionCwd(''); setNewSessionOpen(true) }} />
        <main className={`flex min-h-0 flex-1 overflow-hidden bg-canvas ${sidebarOpen && !sidebarIsland ? 'py-[var(--island-size)] pr-[var(--island-size)] pl-0' : 'p-[var(--island-size)]'}`}>
          <ResizablePanelGroup orientation="horizontal" className="min-h-0 min-w-0 flex-1">
            {sidebarOpen ? (
              <>
                <ResizablePanel id="sidebar" panelRef={sidebarPanelRef} defaultSize="20" minSize={220} maxSize={360}>
                  <div className={`h-full min-h-0 overflow-hidden bg-surface ${sidebarIsland ? 'rounded-xl border-[length:var(--island-size)] border-border shadow-[var(--shadow-raised)]' : ''}`}>
                    <Sidebar
                      sessions={sessions}
                      activeSessionId={activeSession?.id ?? null}
                      onSelectSession={selectSession}
                      onRenameSession={(session) => {
                        setActiveSession(session)
                        setRenameValue(session.title ?? '')
                        setRenameOpen(true)
                      }}
                      onRemoveSession={(session) => {
                        setRemoveTarget(session)
                        setRemoveOpen(true)
                      }}
                      onArchiveSession={(session) => {
                        void window.odela.core
                          .archiveSession(session.id)
                          .then(() => {
                            setSessions((current) => current.filter((item) => item.id !== session.id))
                            if (activeSession?.id === session.id) setActiveSession(null)
                            return refreshSessions()
                          })
                          .catch((error: unknown) =>
                            toast.error(error instanceof Error ? error.message : t('shell.toast.archiveFailed'))
                          )
                      }}
                      onRemoveProject={(cwd) => {
                        setRemoveProject(cwd)
                        setRemoveProjectOpen(true)
                      }}
                      onNewSession={(cwd) => {
                        setNewSessionCwd(cwd)
                        setNewSessionOpen(true)
                      }}
                      updateState={updater.state}
                      onUpdateClick={() => updater.setOpen(true)}
                      onSettings={() => setSettingsOpen(true)}
                    />
                  </div>
                </ResizablePanel>
                <ResizableHandle className="w-[var(--island-size)] shrink-0 bg-transparent" />
              </>
            ) : null}

            <ResizablePanel id="workspace" defaultSize="80" minSize={0}>
              <ResizablePanelGroup orientation="horizontal" className="h-full min-h-0 min-w-0">
                <ResizablePanel id="chat" panelRef={chatPanelRef} defaultSize="70" minSize={rightMaximized ? 0 : 360} collapsible collapsedSize={0}>
              <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border-[length:var(--island-size)] border-border bg-surface shadow-[var(--shadow-raised)]">
                <header className="relative flex h-[58px] shrink-0 items-center border-b border-border px-3">
                  <div className="flex min-w-0 items-center">
                    <Hint
                      label={sidebarOpen ? t('shell.toggleSidebar.collapse') : t('shell.toggleSidebar.expand')}
                      side="bottom"
                    >
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={sidebarOpen ? t('shell.toggleSidebar.collapse') : t('shell.toggleSidebar.expand')}
                        aria-pressed={sidebarOpen}
                        onClick={() => setSidebarOpen((open) => !open)}
                      >
                        <PanelLeft />
                      </Button>
                    </Hint>
                  </div>

                  <div className="pointer-events-none absolute top-1/2 left-1/2 flex w-[min(60%,34rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center">
                    <h1 className="max-w-full truncate text-[14px] leading-5 font-semibold tracking-[-0.01em]">
                      {activeSession?.title || activeSession?.cwd || 'odela'}
                    </h1>
                    <p className="max-w-full truncate text-[10px] text-muted-foreground">
                      {activeSession ? projectName(activeSession.cwd) : t('shell.workspace')}
                    </p>
                  </div>

                  <div className="ml-auto flex items-center gap-0.5">
                    <Hint label={t('shell.toggleRightPanel')} side="bottom">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('shell.toggleRightPanel')}
                        aria-pressed={rightOpen}
                        onClick={toggleRightPanel}
                      >
                        <PanelRight />
                      </Button>
                    </Hint>
                  </div>
                </header>

                {activeSession ? (
                  <SessionView
                    key={`${activeSession.id}-${sessionRevision}`}
                    session={activeSession}
                    onOpenFile={openFile}
                    onSnapshot={(snapshot) => {
                      const next = snapshot.session
                      setSessions((current) =>
                        current.map((session) =>
                          session.id === next.id ? { ...session, ...next } : session
                        )
                      )
                      setActiveSession((current) =>
                        current?.id === next.id ? { ...current, ...next } : current
                      )
                    }}
                    onSessionAction={(action) => {
                      if (action === 'info') setInspectOpen(true)
                      else if (action === 'history' || action === 'goal' || action === 'recap') {
                        openRightTab(action)
                      } else if (action === 'compact') void compactSession()
                    }}
                  />
                ) : (
                  <EmptyWorkspace
                    onNewSession={() => {
                      setNewSessionCwd('')
                      setNewSessionOpen(true)
                    }}
                  />
                )}
              </section>
            </ResizablePanel>

                {rightOpen ? (
                  <>
                    <ResizableHandle className="w-[var(--island-size)] shrink-0 bg-transparent" />
                    <ResizablePanel id="right" panelRef={rightPanelRef} defaultSize="30" minSize={360} maxSize={rightMaximized ? "100" : "70"}>
                    <div className="h-full min-h-0 overflow-hidden rounded-xl border-[length:var(--island-size)] border-border bg-surface shadow-[var(--shadow-raised)]">
                      <SidePanel
                        open={rightOpen}
                        sheet={false}
                        tabs={rightTabs}
                        activeTab={rightTab}
                        maximized={rightMaximized}
                        browserSuspended={settingsOpen || onboardingOpen}
                        cwd={activeSession?.cwd ?? ''}
                        sessionId={activeSession?.id ?? ''}
                        onOpenTab={openRightTab}
                        onNewTab={createNewTab}
                        onSelectTab={setRightTab}
                        onCloseTab={closeRightTab}
                        onHide={hideRightPanel}
                        onToggleMaximize={toggleRightMaximized}
                        onReorderTabs={setRightTabs}
                        onSessionChanged={() => void refreshSessions()}
                        onOpenFile={openFile}
                        allowedTabs={allowedTabs}
                      />
                    </div>
                    </ResizablePanel>
                  </>
                ) : null}
              </ResizablePanelGroup>
            </ResizablePanel>
          </ResizablePanelGroup>
        </main>

        <SessionInspectDialog
        session={activeSession}
        open={inspectOpen}
        onOpenChange={setInspectOpen}
        shellEnabled={capabilities?.shell ?? false}
      />
      <RemoveSessionDialog
        open={removeOpen}
        session={removeTarget}
        onOpenChange={setRemoveOpen}
        onRemove={() => void removeSession()}
      />
      <NewSessionDialog
        key={newSessionCwd}
        open={newSessionOpen}
        onOpenChange={setNewSessionOpen}
        defaultCwd={newSessionCwd}
        defaultHarness={settings.harness}
        onCreated={(session) => {
          setSessions((current) => [...current, session])
          setActiveSession(session)
          void refreshSessions()
        }}
      />
      <RemoveProjectDialog
        open={removeProjectOpen}
        name={removeProject ? projectName(removeProject) : t('shell.projectFallback')}
        count={sessions.filter((session) => session.cwd === removeProject).length}
        onOpenChange={setRemoveProjectOpen}
        onRemove={() => void removeProjectFolder()}
      />
      <RenameSessionDialog
          open={renameOpen}
          onOpenChange={setRenameOpen}
          value={renameValue}
          onValueChange={setRenameValue}
          onSave={() => void renameSession()}
        />

        <AppToaster />

        <SettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          version={status.version}
          sessionId={activeSession?.id}
          authEnabled={capabilities?.auth ?? true}
          onReplayOnboarding={() => {
            setSettingsOpen(false)
            setOnboardingOpen(true)
          }}
        />
        <UpdateDialog
          open={updater.open}
          onOpenChange={updater.setOpen}
          state={updater.state}
          onConfirm={() => void updater.confirm()}
          onRetry={() => void updater.retry()}
          onManualDownload={() => void window.odela.files.openExternal('https://odela.beer/download')}
        />
      </div>
    </TooltipProvider>
  )
}
