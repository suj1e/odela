import { useTranslation } from 'react-i18next'
import { Menu as MenuIcon, PanelLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'
import { useFullscreen } from '@/features/shell/useFullscreen'
import { cn } from 'cn'
import { ChromeBar } from './ChromeBar'

const DARWIN = 'darwin'

export function SidebarTopBar({
  sidebarOpen,
  onToggleSidebar
}: {
  sidebarOpen: boolean
  onToggleSidebar: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const isMac = window.odela.platform === DARWIN
  const fullscreen = useFullscreen()

  return (
    <ChromeBar className={cn(isMac && !fullscreen && 'pl-[88px]')}>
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
    </ChromeBar>
  )
}
