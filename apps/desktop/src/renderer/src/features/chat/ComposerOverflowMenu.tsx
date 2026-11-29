import { MoreHorizontal } from 'lucide-react'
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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <InputGroupButton
          type="button"
          size="icon-sm"
          variant="outline"
          className="rounded-full"
          aria-label="更多输入选项"
        >
          <MoreHorizontal />
        </InputGroupButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-52">
        {running && canQueue ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>发送方式</DropdownMenuLabel>
            {canSteer ? (
              <DropdownMenuItem onSelect={() => onQueueMode('steer')}>
                插入当前 turn
              </DropdownMenuItem>
            ) : null}
            {canFollowUp ? (
              <DropdownMenuItem onSelect={() => onQueueMode('followUp')}>
                下一轮发送
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
