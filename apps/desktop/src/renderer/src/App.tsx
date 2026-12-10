import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AppStatus } from '@shared/ipc'
import { TooltipProvider } from '@/components/ui/tooltip'
import { BackgroundLayer } from '@/features/background/BackgroundLayer'
import { TopBar } from '@/features/shell/TopBar'
import { ChatPane } from '@/features/shell/ChatPane'
import { PluginCatalogPage } from '@/features/plugins/PluginCatalogPage'
import { AppDialogs } from '@/features/shell/AppDialogs'
import { toast } from 'sonner'
import { WorkspaceLayout } from '@/features/shell/WorkspaceLayout'
import { isOnboarded, OnboardingFlow } from '@/features/onboarding/OnboardingFlow'
import { useUpdater } from '@/features/updater/useUpdater'
import { SidePanel, RIGHT_TABS, type RightTab } from '@/features/side-panel/SidePanel'
import { useSidePanelTabs } from '@/features/side-panel/useSidePanelTabs'
import { usePaneEvents } from '@/features/side-panel/usePaneEvents'
import { useFileOpenRequest } from '@/features/files/useFileOpenRequest'
import { useRightDockLayout } from '@/features/side-panel/useRightDockLayout'
import { Sidebar } from '@/features/sidebar/Sidebar'
import { useSessionCollection } from '@/features/session/useSessionCollection'
import { useSessionActions } from '@/features/session/useSessionActions'
import { useNotificationClick } from '@/features/session/useNotificationClick'
import { usePluginHost } from '@/plugins/PluginProvider'
import { useOpenFileInTab } from '@/features/tabs/useOpenFileInTab'

const initialStatus: AppStatus = { core: 'connecting', version: '0.1.0' }

export function App(): React.JSX.Element {
  const { t } = useTranslation()
  const [status, setStatus] = useState<AppStatus>(initialStatus)
  const shellRef = useRef<HTMLDivElement>(null)
  const {
    sessions,
    setSessions,
    activeSession,
    setActiveSession,
    sessionRevision,
    refreshSessions,
    selectSession
  } = useSessionCollection(status.core)
  const {
    renameOpen,
    renameValue,
    removeTarget,
    removeOpen,
    removeProjectOpen,
    newSessionOpen,
    newSessionCwd,
    detailsTarget,
    detailsOpen,
    exportingSessionId,
    removeProjectName,
    removeProjectCount,
    setRenameOpen,
    setDetailsOpen,
    setRenameValue,
    setRemoveOpen,
    setRemoveProjectOpen,
    setNewSessionOpen,
    openRename,
    openRemove,
    openRemoveProject,
    openNewSession,
    openDetails,
    exportSession,
    copyLastReply,
    renameSession,
    removeSession,
    removeProjectFolder
  } = useSessionActions({
    sessions,
    setSessions,
    activeSession,
    setActiveSession,
    refreshSessions
  })
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [hostTitle, setHostTitle] = useState<string | null>(null)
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
  const [pluginsOpen, setPluginsOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(() => !isOnboarded())
  const updater = useUpdater()

  useEffect(() => {
    if (!sidebarOpen) return
    const shell = shellRef.current
    const sidebar = shell?.querySelector<HTMLElement>('[data-slot="sidebar"]')
    const handle = shell?.querySelector<HTMLElement>('[data-slot="resizable-handle"]')
    if (!shell || !sidebar || !handle) return

    const sync = (): void => {
      shell.style.setProperty('--sidebar-px', `${handle.getBoundingClientRect().x}px`)
    }
    sync()
    const frame = requestAnimationFrame(sync)
    const observer = new ResizeObserver(sync)
    observer.observe(sidebar)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [sidebarOpen])


  const allowedTabs = RIGHT_TABS.map((tab) => tab.id)

  const handleSelectSession = useCallback(
    (session: Parameters<typeof selectSession>[0]) => {
      setPluginsOpen(false)
      selectSession(session)
    },
    [selectSession]
  )

  const handleNewSession = useCallback(
    (cwd?: string) => {
      setPluginsOpen(false)
      openNewSession(cwd)
    },
    [openNewSession]
  )

  const togglePlugins = useCallback(() => {
    setPluginsOpen((open) => !open)
  }, [])

  useEffect(() => {
    if (pluginsOpen) hideRightPanel()
  }, [hideRightPanel, pluginsOpen])

  useNotificationClick(sessions, handleSelectSession, setSessions)

  useEffect(() => {
    if (!activeSession) setHostTitle(null)
  }, [activeSession])

  const toggleRightPanel = useCallback(() => {
    if (pluginsOpen) return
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
  }, [createNewTab, hideRightPanel, pluginsOpen, rightOpen, rightTab, rightTabs])

  useEffect(() => {
    const offSidebar = window.odela.app.onToggleSidebar(() => setSidebarOpen((open) => !open))
    const offRight = window.odela.app.onToggleRightPanel(() => toggleRightPanel())
    return () => {
      offSidebar()
      offRight()
    }
  }, [toggleRightPanel])

  useEffect(
    () =>
      window.odela.app.onOpenTab((tab) => {
        if (!RIGHT_TABS.some((entry) => entry.id === tab)) return
        setRightOpen(true)
        openRightTab(tab as RightTab)
      }),
    [openRightTab]
  )


  useEffect(() => {
    void window.odela.app.getStatus().then(setStatus)
    return window.odela.app.onStatus(setStatus)
  }, [])
  useEffect(() => {
    if (window.odela.platform === 'darwin') return
    const overlay = (
      navigator as Navigator & {
        windowControlsOverlay?: {
          getTitlebarAreaRect?: () => DOMRect
          addEventListener?: (type: string, listener: () => void) => void
          removeEventListener?: (type: string, listener: () => void) => void
        }
      }
    ).windowControlsOverlay
    if (!overlay?.getTitlebarAreaRect) return
    let last: 'left' | 'right' | null = null
    let frame: number | null = null
    const sync = (): void => {
      if (frame !== null) return
      frame = requestAnimationFrame(() => {
        frame = null
        const rect = overlay.getTitlebarAreaRect?.()
        if (!rect) return
        const side = rect.x > 0 ? 'left' : 'right'
        if (side === last) return
        last = side
        void window.odela.app.setWindowControlsSide(side)
      })
    }
    sync()
    overlay.addEventListener?.('geometrychange', sync)
    return () => {
      overlay.removeEventListener?.('geometrychange', sync)
      if (frame !== null) cancelAnimationFrame(frame)
    }
  }, [])

  useEffect(() => {
    let current: boolean | null = null
    const sync = (): void => {
      const dimmed = Boolean(
        document.querySelector(
          '[data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"], [data-slot="sheet-overlay"]'
        )
      )
      if (dimmed === current) return
      current = dimmed
      void window.odela.app.setTitleBarDimmed(dimmed)
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-state']
    })
    return () => {
      observer.disconnect()
      void window.odela.app.setTitleBarDimmed(false)
    }
  }, [])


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
      <BackgroundLayer />
      <div
        ref={shellRef}
        className="relative z-10 flex h-full flex-col overflow-hidden bg-transparent text-foreground"
      >
        <TopBar
          sessionTitle={
            pluginsOpen ? t('shell.plugins.title') : activeSession?.title || activeSession?.cwd || 'odela'
          }
          extensionTitle={pluginsOpen ? undefined : (hostTitle ?? undefined)}
          rightPanelEnabled={!pluginsOpen}
          showNotifications={!pluginsOpen}
          sidebarOpen={sidebarOpen}
          rightOpen={rightOpen}
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
          onToggleRightPanel={toggleRightPanel}
          onOpenSettings={() => setSettingsOpen(true)}
          onNewSession={() => handleNewSession()}
          sessions={sessions}
          onSelectSession={handleSelectSession}
        />
        <WorkspaceLayout
          sidebarOpen={sidebarOpen}
          rightOpen={rightOpen}
          rightMaximized={rightMaximized}
          sidebarPanelRef={sidebarPanelRef}
          chatPanelRef={chatPanelRef}
          rightPanelRef={rightPanelRef}
          onSidebarResize={(size) => {
            shellRef.current?.style.setProperty('--sidebar-px', `${size.inPixels}px`)
          }}
          sidebar={
            <div className="app-sidebar-surface h-full min-h-0 overflow-hidden">
              <Sidebar
                sessions={sessions}
                activeSessionId={pluginsOpen ? null : (activeSession?.id ?? null)}
                onSelectSession={handleSelectSession}
                onRenameSession={openRename}
                onRemoveSession={openRemove}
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
                onRemoveProject={openRemoveProject}
                onNewSession={handleNewSession}
                onSessionDetails={openDetails}
                onExportSession={(session) => void exportSession(session)}
                onCopyLastReply={(session) => void copyLastReply(session)}
                pluginsActive={pluginsOpen}
                onOpenPlugins={togglePlugins}
                updateState={updater.state}
                onUpdateClick={() => updater.setOpen(true)}
                onSettings={() => setSettingsOpen(true)}
              />
            </div>
          }
          chat={
            pluginsOpen ? (
              <PluginCatalogPage />
            ) : (
            <ChatPane
              session={activeSession}
              revision={sessionRevision}
              onOpenFile={openFile}
              onHostTitleChange={(title) => setHostTitle(title ?? null)}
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
              onNewSession={() => handleNewSession()}
            />
            )
          }
          right={
            <div className="app-panel-surface h-full min-h-0 overflow-hidden">
              <SidePanel
                open={rightOpen}
                sheet={false}
                tabs={rightTabs}
                activeTab={rightTab}
                maximized={rightMaximized}
                browserSuspended={settingsOpen || onboardingOpen || pluginsOpen}
                cwd={activeSession?.cwd ?? ''}
                sessionId={activeSession?.id ?? ''}
                onOpenTab={openRightTab}
                onNewTab={createNewTab}
                onSelectTab={setRightTab}
                onCloseTab={closeRightTab}
                onHide={hideRightPanel}
                onToggleMaximize={toggleRightMaximized}
                onReorderTabs={setRightTabs}
                onOpenFile={openFile}
                allowedTabs={allowedTabs}
              />
            </div>
          }
        />

      <AppDialogs
        removeOpen={removeOpen}
        removeTarget={removeTarget}
        onRemoveOpenChange={setRemoveOpen}
        onRemove={() => void removeSession()}
        newSessionOpen={newSessionOpen}
        newSessionCwd={newSessionCwd}
        onNewSessionOpenChange={setNewSessionOpen}
        onSessionCreated={(session) => {
          setSessions((current) => [...current, session])
          setActiveSession(session)
          setPluginsOpen(false)
          void refreshSessions()
        }}
        removeProjectOpen={removeProjectOpen}
        removeProjectName={removeProjectName}
        removeProjectCount={removeProjectCount}
        onRemoveProjectOpenChange={setRemoveProjectOpen}
        onRemoveProject={() => void removeProjectFolder()}
        renameOpen={renameOpen}
        renameValue={renameValue}
        onRenameOpenChange={setRenameOpen}
        onRenameValueChange={setRenameValue}
        onRenameSave={() => void renameSession()}
        detailsOpen={detailsOpen}
        detailsTarget={detailsTarget}
        exportingSessionId={exportingSessionId}
        onDetailsOpenChange={setDetailsOpen}
        onDetailsExport={() => {
          if (detailsTarget) void exportSession(detailsTarget)
        }}
        onDetailsCopyLastReply={() => {
          if (detailsTarget) void copyLastReply(detailsTarget)
        }}
        settingsOpen={settingsOpen}
        version={status.version}
        onSettingsOpenChange={setSettingsOpen}
        onReplayOnboarding={() => {
          setSettingsOpen(false)
          setOnboardingOpen(true)
        }}
        updaterOpen={updater.open}
        updaterState={updater.state}
        onUpdaterOpenChange={updater.setOpen}
        onUpdaterConfirm={() => void updater.confirm()}
        onUpdaterRetry={() => void updater.retry()}
        onManualDownload={() => void window.odela.files.openExternal('https://odela.beer/download')}
      />
      </div>
    </TooltipProvider>
  )
}
