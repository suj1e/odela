import { useTranslation } from 'react-i18next'
import { History, MessageSquareQuote } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'

export function SessionQuickActions({
  onHistory,
  onBtw
}: {
  onHistory: () => void
  onBtw: () => void
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <>
      <Hint label={t('session.history.header')} side="bottom">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('session.history.header')}
          onClick={onHistory}
        >
          <History />
        </Button>
      </Hint>
      <Hint label={t('session.btw.header')} side="bottom">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('session.btw.header')}
          onClick={onBtw}
        >
          <MessageSquareQuote />
        </Button>
      </Hint>
    </>
  )
}
