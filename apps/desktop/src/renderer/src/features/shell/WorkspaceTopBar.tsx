import { useTranslation } from 'react-i18next'
import { PanelRight, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'
import { NotificationCenter } from '@/features/notifications/NotificationCenter'
import { useFullscreen } from '@/features/shell/useFullscreen'
import { cn } from 'cn'
import { ChromeBar } from './ChromeBar'

const DARWIN = 'darwin'

export function WorkspaceTopBar({
  sessionTitle,
  extensionTitle,
  rightOpen,
  divider = true,
  rightPanelEnabled = true,
  showNotifications = true,
  onToggleRightPanel,
  sessions,
  onSelectSession
}: {
  sessionTitle: string
  extensionTitle?: string
  rightOpen: boolean
  divider?: boolean
  rightPanelEnabled?: boolean
  showNotifications?: boolean
  onToggleRightPanel: () => void
  sessions: Parameters<typeof NotificationCenter>[0]['sessions']
  onSelectSession: Parameters<typeof NotificationCenter>[0]['onSelectSession']
}): React.JSX.Element {
  const { t } = useTranslation()
  const isMac = window.odela.platform === DARWIN
  const fullscreen = useFullscreen()

  return (
    <ChromeBar
      className={cn(
        'relative w-full min-w-0',
        divider &&
          'after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-[var(--app-divider)] after:content-[""]',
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
    </ChromeBar>
  )
}
