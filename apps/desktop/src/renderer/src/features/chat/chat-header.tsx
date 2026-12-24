import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleIcon,
  CircleSlashIcon,
  LoaderCircleIcon,
  PencilIcon,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Bot, BotStatus } from '@shared/protocol'
import { BlobAvatar } from '@/features/bots/blob-avatar'
import { botStatusPresentation, type BotStatusTone } from './bot-status'

interface ChatHeaderProps {
  bot: Bot
  online: boolean
  onEditBot: (bot: Bot) => void
}

const STATUS_ICON: Record<BotStatus, LucideIcon> = {
  working: LoaderCircleIcon,
  idle: CircleIcon,
  done: CircleCheckIcon,
  blocked: CircleSlashIcon,
  error: CircleAlertIcon,
}

const STATUS_TONE_CLASS: Record<BotStatusTone, string> = {
  brand: 'text-brand',
  muted: 'text-muted-foreground',
  destructive: 'text-destructive',
}

export function ChatHeader({ bot, online, onEditBot }: ChatHeaderProps) {
  const status = botStatusPresentation(bot.status)
  const StatusIcon = bot.status ? STATUS_ICON[bot.status] : CircleDashedIcon

  return (
    <header className="grid shrink-0 grid-cols-[2rem_minmax(0,24rem)_2rem] items-start justify-center gap-3 px-4 pt-8 pb-3">
      <div aria-hidden="true" />
      <div className="relative flex flex-col items-center rounded-2xl border bg-card px-5 pt-10 pb-3 text-card-foreground">
        <div
          data-chat-header-avatar
          className="absolute -top-8 left-1/2 flex size-16 -translate-x-1/2 items-center justify-center rounded-full border-2 border-card bg-muted"
        >
          <BlobAvatar
            color={bot.color}
            avatar={bot.avatar}
            seed={bot.id}
            className="size-12 shrink-0"
          />
        </div>
        <span className="max-w-full truncate text-lg font-semibold">{bot.name}</span>
        <span
          data-chat-header-status={bot.status ?? 'none'}
          className={cn(
            'mt-1 flex min-w-0 max-w-full items-center gap-1.5 text-xs',
            STATUS_TONE_CLASS[status.tone],
          )}
        >
          <StatusIcon
            aria-hidden="true"
            className={cn('size-3.5 shrink-0', bot.status === 'working' && 'animate-spin')}
          />
          <span className="truncate">{status.label}</span>
        </span>
      </div>
      <div className="justify-self-end">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`编辑 ${bot.name}`}
          disabled={!online}
          onClick={() => onEditBot(bot)}
        >
          <PencilIcon aria-hidden="true" />
        </Button>
      </div>
    </header>
  )
}
