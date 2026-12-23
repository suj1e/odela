import { CircleAlertIcon, SearchIcon } from 'lucide-react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Spinner } from '@/components/ui/spinner'
import type { Bot, SearchHit } from '@shared/protocol'
import type { SearchState } from '@/state/app-reducer'
import { formatUnreadCount, highlightParts, summaryOf } from '@/state/selectors'
import { BlobAvatar } from './blob-avatar'

const shortTime = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function roleLabel(role: SearchHit['message']['role']): string {
  if (role === 'bot') return 'Bot'
  if (role === 'user') return '你'
  return '系统'
}

interface BotSearchResultsProps {
  bots: Bot[]
  search: SearchState
  onPickBot: (bot: Bot) => void
  onPickMessage: (hit: SearchHit) => void
  onRetrySearch: () => void
  onRetryJump: () => void
  onClear: () => void
}

export function BotSearchResults({
  bots,
  search,
  onPickBot,
  onPickMessage,
  onRetrySearch,
  onRetryJump,
  onClear,
}: BotSearchResultsProps) {
  if (search.loading && !search.result) {
    return (
      <div role="status" className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-muted-foreground">
        <Spinner aria-label="正在搜索" />
        <span>正在搜索…</span>
      </div>
    )
  }
  if (search.error) {
    return (
      <div className="px-3 py-4">
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>搜索失败</AlertTitle>
          <AlertDescription>{search.error}</AlertDescription>
          <AlertAction>
            <Button type="button" variant="outline" size="xs" onClick={onRetrySearch}>
              重试
            </Button>
          </AlertAction>
        </Alert>
      </div>
    )
  }
  const result = search.result
  if (!result || (result.bots.length === 0 && result.messages.length === 0)) {
    return (
      <Empty className="gap-2 border-0 p-6">
        <EmptyHeader className="gap-1">
          <EmptyTitle>没有找到匹配的 Bot 或消息</EmptyTitle>
        </EmptyHeader>
        <Button type="button" variant="link" size="sm" onClick={onClear}>
          清除搜索
        </Button>
      </Empty>
    )
  }
  const botName = (botId: string): string =>
    bots.find((bot) => bot.id === botId)?.name ??
    result.bots.find((bot) => bot.id === botId)?.name ??
    botId

  return (
    <div className="flex flex-col gap-2">
      {search.jumpError ? (
        <div className="px-2 pt-1">
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden="true" />
            <AlertTitle>无法定位消息</AlertTitle>
            <AlertDescription>{search.jumpError}</AlertDescription>
            <AlertAction>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={search.jumpLoading}
                onClick={onRetryJump}
              >
                重试
              </Button>
            </AlertAction>
          </Alert>
        </div>
      ) : null}
      {search.jumpLoading ? (
        <div role="status" className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
          <Spinner aria-label="正在定位消息" />
          <span>正在定位消息…</span>
        </div>
      ) : null}
      <CommandList className="max-h-none overflow-visible">
        {result.bots.length > 0 ? (
          <CommandGroup heading="Bots">
            {result.bots.map((bot) => (
              <CommandItem
                key={bot.id}
                value={`bot-${bot.id}`}
                disabled={search.jumpLoading}
                onSelect={() => onPickBot(bot)}
              >
                <BlobAvatar color={bot.color} avatar={bot.avatar} seed={bot.id} className="size-7 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{bot.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{summaryOf(bot)}</span>
                </div>
                {bot.unread_count > 0 ? (
                  <Badge variant="secondary" className="h-5 min-w-5 justify-center rounded-full px-1.5 text-xs">
                    {formatUnreadCount(bot.unread_count)}
                  </Badge>
                ) : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {result.messages.length > 0 ? (
          <CommandGroup heading="消息">
            {result.messages.map((hit) => (
              <CommandItem
                key={`${hit.botId}-${hit.message.id}`}
                value={`msg-${hit.botId}-${hit.message.id}`}
                disabled={search.jumpLoading}
                onSelect={() => onPickMessage(hit)}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-xs text-muted-foreground">
                    {botName(hit.botId)} · {roleLabel(hit.message.role)} ·{' '}
                    {shortTime.format(new Date(hit.message.ts))}
                  </span>
                  <span className="line-clamp-2 text-sm text-foreground">
                    {highlightParts(hit.snippet, search.query).map((part, index) =>
                      part.match ? (
                        <mark key={index} className="rounded-sm bg-brand/20 px-0.5 text-foreground">
                          {part.text}
                        </mark>
                      ) : (
                        <span key={index}>{part.text}</span>
                      ),
                    )}
                  </span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
      {result.messages.length >= 50 ? (
        <p className="px-3 text-xs text-muted-foreground">仅显示前 50 条消息结果</p>
      ) : null}
    </div>
  )
}
