import { useTranslation } from 'react-i18next'
import { History } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'

export function SessionQuickActions({
  onHistory
}: {
  onHistory: () => void
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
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
  )
}
