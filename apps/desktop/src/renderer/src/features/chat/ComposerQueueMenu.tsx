import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { InputGroupButton } from '@/components/ui/input-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'

export function ComposerQueueMenu({
  mode,
  canSteer,
  canFollowUp,
  onMode
}: {
  mode: 'steer' | 'followUp'
  canSteer: boolean
  canFollowUp: boolean
  onMode: (mode: 'steer' | 'followUp') => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <InputGroupButton
          type="button"
          size="sm"
          variant="outline"
          className="gap-1 rounded-full px-2 text-[10px]"
          aria-label={t('chat.composer.queueModeAria', {
            mode:
              mode === 'steer'
                ? t('chat.composer.steerShort')
                : t('chat.composer.followUpShort')
          })}
        >
          {mode === 'steer'
            ? t('chat.composer.steerShort')
            : t('chat.composer.followUpShort')}
          <ChevronDown data-icon="inline-end" />
        </InputGroupButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-52">
        <DropdownMenuGroup>
          {canSteer ? (
            <DropdownMenuItem onSelect={() => onMode('steer')}>
              {t('chat.composer.steer')}
            </DropdownMenuItem>
          ) : null}
          {canFollowUp ? (
            <DropdownMenuItem onSelect={() => onMode('followUp')}>
              {t('chat.composer.followUp')}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
