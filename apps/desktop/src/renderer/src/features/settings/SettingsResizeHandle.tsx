import { Grip } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function SettingsResizeHandle({
  onPointerDown,
  onDoubleClick,
  onKeyDown
}: {
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
  onDoubleClick: () => void
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-label={t('settings.dialog.resize')}
      title={`${t('settings.dialog.resize')} · ${t('settings.dialog.resizeReset')}`}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      className="absolute right-0 bottom-0 z-10 flex size-5 cursor-nwse-resize touch-none items-end justify-end p-1 text-muted-foreground/60 transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <Grip className="size-3 rotate-45" aria-hidden="true" />
    </button>
  )
}
