import { useTranslation } from 'react-i18next'

export function SessionLoading(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div
      className="flex min-h-0 flex-1 items-center justify-center px-8 pb-8"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="session-loader-orb" aria-hidden>
          <span className="session-loader-ring" />
          <span className="session-loader-ring is-secondary" />
          <span className="session-loader-core" />
        </div>
        <p className="text-xs text-muted-foreground">{t('chat.session.loading')}</p>
      </div>
    </div>
  )
}
