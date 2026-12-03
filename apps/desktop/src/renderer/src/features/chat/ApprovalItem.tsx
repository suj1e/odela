import { ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceUiAnswer, WorkspaceUiRequest } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'

export function ApprovalItem({
  request,
  onAnswer
}: {
  request: WorkspaceUiRequest
  onAnswer: (value: WorkspaceUiAnswer) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Item variant="outline" size="sm" className="my-1">
      <ItemMedia variant="icon">
        <ShieldCheck />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{request.title}</ItemTitle>
        <ItemDescription>{request.message ?? t('chat.approval.defaultMessage')}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          size="sm"
          variant="outline"
          aria-label={t('chat.approval.denyAria', { title: request.title })}
          onClick={() => onAnswer({ confirmed: false })}
        >
          {t('chat.actions.deny')}
        </Button>
        <Button
          size="sm"
          aria-label={t('chat.approval.allowAria', { title: request.title })}
          onClick={() => onAnswer({ confirmed: true })}
        >
          {t('chat.actions.allow')}
        </Button>
      </ItemActions>
    </Item>
  )
}
