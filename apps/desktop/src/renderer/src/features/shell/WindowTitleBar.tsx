import { useEffect, useRef } from 'react'
import { Menu as MenuIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export function WindowTitleBar({
  onOpenSettings,
  onNewSession
}: {
  onOpenSettings: () => void
  onNewSession: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const settingsRef = useRef(onOpenSettings)
  const newSessionRef = useRef(onNewSession)
  settingsRef.current = onOpenSettings
  newSessionRef.current = onNewSession

  useEffect(() => {
    const offSettings = window.odela.app.onOpenSettings(() => settingsRef.current())
    const offNewSession = window.odela.app.onNewSession(() => newSessionRef.current())
    return () => {
      offSettings()
      offNewSession()
    }
  }, [])

  return (
    <div
      className="flex h-9 shrink-0 items-center px-2 [-webkit-app-region:drag]"
      onDoubleClick={() => void window.odela.app.toggleMaximize()}
    >
      {window.odela.platform === 'darwin' ? null : (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="[-webkit-app-region:no-drag]"
          aria-label={t('shell.menu')}
          onClick={() => void window.odela.app.popupMenu()}
        >
          <MenuIcon />
        </Button>
      )}
    </div>
  )
}
