import { Check, MoreHorizontal } from 'lucide-react'
import { cn } from 'cn'
import { InputGroupButton } from '@/components/ui/input-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { APPROVAL_MODES } from './composer-options'

export function ComposerOverflowMenu({
  approvalMode,
  running,
  canQueue,
  canSteer,
  canFollowUp,
  onApproval,
  onQueueMode
}: {
  approvalMode?: string
  running: boolean
  canQueue: boolean
  canSteer: boolean
  canFollowUp: boolean
  onApproval?: (mode: string) => void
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
        <DropdownMenuGroup>
          <DropdownMenuLabel>审批模式</DropdownMenuLabel>
          {APPROVAL_MODES.map(([mode, label]) => (
            <DropdownMenuItem key={mode} onSelect={() => onApproval?.(mode)}>
              <Check className={cn('opacity-0', approvalMode === mode && 'opacity-100')} />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {running && canQueue ? (
          <>
            <DropdownMenuSeparator />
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
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
