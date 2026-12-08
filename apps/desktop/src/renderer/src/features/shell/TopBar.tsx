import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Menu as MenuIcon, PanelLeft, PanelRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'
import { cn } from 'cn'

const DARWIN = 'darwin'

export function TopBar({
  sessionTitle,
  sidebarOpen,
  rightOpen,
  onToggleSidebar,
  onToggleRightPanel,
  onOpenSettings,
  onNewSession
}: {
  sessionTitle: string
  sidebarOpen: boolean
  rightOpen: boolean
  onToggleSidebar: () => void
  onToggleRightPanel: () => void
  onOpenSettings: () => void
  onNewSession: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const settingsRef = useRef(onOpenSettings)
  const newSessionRef = useRef(onNewSession)
  settingsRef.current = onOpenSettings
  newSessionRef.current = onNewSession
  const isMac = window.odela.platform === DARWIN

  useEffect(() => {
    const offSettings = window.odela.app.onOpenSettings(() => settingsRef.current())
    const offNewSession = window.odela.app.onNewSession(() => newSessionRef.current())
    return () => {
      offSettings()
      offNewSession()
    }
  }, [])

  return (
    <header
      className="flex h-11 shrink-0 items-stretch border-b border-border [-webkit-app-region:drag]"
      onDoubleClick={() => void window.odela.app.toggleMaximize()}
    >
      <div
        style={{ width: sidebarOpen ? 'var(--sidebar-px, 20%)' : isMac ? '120px' : '76px' }}
        className={cn(
          'flex h-full shrink-0 items-center gap-0.5 border-r px-2',
          sidebarOpen ? 'border-border bg-surface' : 'border-transparent bg-canvas',
          isMac && 'pl-[88px]'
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
          'flex min-w-0 flex-1 items-center gap-2 bg-canvas px-2',
          isMac ? 'pr-2' : 'pr-[150px]'
        )}
      >
        <span
          className="min-w-0 flex-1 truncate text-[13px] leading-5 font-semibold tracking-[-0.01em]"
          title={sessionTitle}
        >
          {sessionTitle}
        </span>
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
      </div>
    </header>
  )
}
