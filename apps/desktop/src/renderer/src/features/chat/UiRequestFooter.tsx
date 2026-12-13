import { useTranslation } from 'react-i18next'
import type { WorkspaceUiAnswer } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

export function UiRequestFooter({
  isConfirm,
  expired,
  canSubmit,
  hint,
  primaryLabel,
  onAnswer,
  onPrimary,
  onCancel
}: {
  isConfirm: boolean
  expired: boolean
  canSubmit: boolean
  hint: string
  primaryLabel: string
  onAnswer: (value: WorkspaceUiAnswer) => void
  onPrimary: () => void
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <>
      <Separator className="mt-3" />
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5">
        <p className="min-w-0 flex-1 text-[10px] leading-4 text-muted-foreground">{hint}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          {isConfirm ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="focus-visible:ring-0"
                disabled={expired}
                onClick={() => onAnswer({ confirmed: false })}
              >
                {t('chat.actions.deny')}
              </Button>
              <Button
                type="button"
                size="sm"
                className="focus-visible:ring-0"
                disabled={expired}
                onClick={() => onAnswer({ confirmed: true })}
              >
                {t('chat.actions.allow')}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="focus-visible:ring-0"
                disabled={expired}
                onClick={onCancel}
              >
                {t('chat.actions.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                className="focus-visible:ring-0"
                disabled={!canSubmit}
                onClick={onPrimary}
              >
                {primaryLabel}
              </Button>
            </>
          )}
        </div>
      </div>
    </>
  )

}
