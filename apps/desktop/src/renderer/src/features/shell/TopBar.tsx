import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Menu as MenuIcon, PanelLeft, PanelRight, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'
import { NotificationCenter } from '@/features/notifications/NotificationCenter'
import { useFullscreen } from '@/features/shell/useFullscreen'
import { cn } from 'cn'

const DARWIN = 'darwin'

export function TopBar({
  sessionTitle,
  extensionTitle,
  sidebarOpen,
  rightOpen,
  rightPanelEnabled = true,
  showNotifications = true,
  onToggleSidebar,
  onToggleRightPanel,
  onOpenSettings,
  onNewSession,
  sessions,
  onSelectSession
}: {
  sessionTitle: string
  extensionTitle?: string
  sidebarOpen: boolean
  rightOpen: boolean
  rightPanelEnabled?: boolean
  showNotifications?: boolean
  onToggleSidebar: () => void
  onToggleRightPanel: () => void
  onOpenSettings: () => void
  onNewSession: () => void
  sessions: Parameters<typeof NotificationCenter>[0]['sessions']
  onSelectSession: Parameters<typeof NotificationCenter>[0]['onSelectSession']
}): React.JSX.Element {
  const { t } = useTranslation()
  const settingsRef = useRef(onOpenSettings)
  const newSessionRef = useRef(onNewSession)
  settingsRef.current = onOpenSettings
  newSessionRef.current = onNewSession
  const isMac = window.odela.platform === DARWIN
  const fullscreen = useFullscreen()

  useEffect(() => {
    const offSettings = window.odela.app.onOpenSettings(() => settingsRef.current())
    const offNewSession = window.odela.app.onNewSession(() => newSessionRef.current())
    return () => {
      offSettings()
      offNewSession()
    }
  }, [])

  return (
    <>
    <header
      className="flex h-11 shrink-0 items-stretch [-webkit-app-region:drag]"
      onDoubleClick={() => {
        if (!fullscreen) void window.odela.app.toggleMaximize()
      }}
    >
      <div
        style={{
          width: sidebarOpen
            ? 'calc(var(--sidebar-px, 20%) + 1px)'
            : isMac && !fullscreen
              ? '120px'
              : '76px'
        }}
        className={cn(
          'flex h-full shrink-0 items-center gap-0.5 border-r px-2',
          sidebarOpen ? 'app-sidebar-surface border-border' : 'app-workspace-surface border-transparent',
          isMac && !fullscreen && 'pl-[88px]'
        )}
      >
        {isMac ? null : (
          <Hint label={t('shell.menu')} side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="[-webkit-app-region:no-drag]"
              aria-label={t('shell.menu')}
              onClick={() => void window.odela.app.popupMenu()}
            >
              <MenuIcon data-icon="inline-start" />
            </Button>
          </Hint>
        )}
        <Hint
          label={
            sidebarOpen
              ? t('shell.toggleSidebar.collapse')
              : t('shell.toggleSidebar.expand')
          }
          side="bottom"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="[-webkit-app-region:no-drag]"
            aria-label={
              sidebarOpen
                ? t('shell.toggleSidebar.collapse')
                : t('shell.toggleSidebar.expand')
            }
            aria-pressed={sidebarOpen}
            onClick={onToggleSidebar}
          >
            <PanelLeft data-icon="inline-start" />
          </Button>
        </Hint>
      </div>

      <div
        className={cn(
          'app-workspace-surface flex min-w-0 flex-1 items-center gap-2 px-2',
          isMac || fullscreen ? 'pr-2' : 'pr-[150px]'
        )}
      >
        <span
          className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] leading-5 font-semibold tracking-[-0.01em]"
          title={extensionTitle ? `${extensionTitle} — ${sessionTitle}` : sessionTitle}
        >
          {extensionTitle ? (
            <Sparkles className="size-3 shrink-0 text-primary" aria-label="Extension title" />
          ) : null}
          <span className="truncate">{extensionTitle || sessionTitle}</span>
        </span>
        {rightPanelEnabled ? (
          <Hint label={t('shell.toggleRightPanel')} side="bottom">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="[-webkit-app-region:no-drag]"
              aria-label={t('shell.toggleRightPanel')}
              aria-pressed={rightOpen}
              onClick={onToggleRightPanel}
            >
              <PanelRight data-icon="inline-end" />
            </Button>
          </Hint>
        ) : null}
        {showNotifications ? (
          <NotificationCenter sessions={sessions} onSelectSession={onSelectSession} />
        ) : null}
      </div>
    </header>
    <div aria-hidden="true" className="h-px w-full shrink-0 bg-border" />
    </>
  )
}
