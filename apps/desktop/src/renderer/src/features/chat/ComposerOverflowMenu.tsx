import { MoreHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { InputGroupButton } from '@/components/ui/input-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'

export function ComposerOverflowMenu({
  running,
  canQueue,
  canSteer,
  canFollowUp,
  onQueueMode
}: {
  running: boolean
  canQueue: boolean
  canSteer: boolean
  canFollowUp: boolean
  onQueueMode: (mode: 'steer' | 'followUp') => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <InputGroupButton
          type="button"
          size="icon-sm"
          variant="outline"
          className="rounded-full"
          aria-label={t('chat.composer.moreOptions')}
        >
          <MoreHorizontal />
        </InputGroupButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-52">
        {running && canQueue ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('chat.composer.sendMode')}</DropdownMenuLabel>
            {canSteer ? (
              <DropdownMenuItem onSelect={() => onQueueMode('steer')}>
                {t('chat.composer.steer')}
              </DropdownMenuItem>
            ) : null}
            {canFollowUp ? (
              <DropdownMenuItem onSelect={() => onQueueMode('followUp')}>
                {t('chat.composer.followUp')}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
