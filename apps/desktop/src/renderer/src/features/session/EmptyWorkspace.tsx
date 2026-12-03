import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@/components/ui/empty'

export function EmptyWorkspace({ onNewSession }: { onNewSession: () => void }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Empty className="border-0">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Sparkles />
        </EmptyMedia>
        <EmptyTitle>{t('shell.empty.title')}</EmptyTitle>
        <EmptyDescription>{t('shell.empty.description')}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" onClick={onNewSession}>
          {t('shell.empty.newSession')}
        </Button>
      </EmptyContent>
    </Empty>
  )
}
