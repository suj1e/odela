import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, CircleAlert, CircleCheck, Trash2, TriangleAlert } from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Hint } from '@/features/hints/Hint'
import { timeAgo } from '@/lib/time'
import { useInboxNotifications, type InboxItem } from './useInboxNotifications'

export function NotificationCenter({
  sessions,
  onSelectSession
}: {
  sessions: SessionSummary[]
  onSelectSession: (session: SessionSummary) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const { items, unread, markRead, markAllRead, clearAll } = useInboxNotifications()
  const [open, setOpen] = useState(false)

  function openItem(item: InboxItem): void {
    markRead(item.id)
    setOpen(false)
    const session = sessions.find((entry) => entry.id === item.sessionId)
    if (session) {
      onSelectSession(session)
      return
    }
    void window.odela.core.listSessions().then((next) => {
      const target = next.find((entry) => entry.id === item.sessionId)
      if (target) onSelectSession(target)
    })
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Hint label={t('shell.notifications.label')} side="top">
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="relative shrink-0 text-muted-foreground [-webkit-app-region:no-drag] hover:bg-transparent hover:text-foreground"
            aria-label={t('shell.notifications.aria', { count: unread })}
          >
            <Bell />
            {unread > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground tabular-nums">
                {unread > 9 ? '9+' : unread}
              </span>
            ) : null}
          </Button>
        </PopoverTrigger>
      </Hint>
      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="w-[min(360px,calc(100vw-24px))] p-0"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <p className="text-sm font-medium">{t('shell.notifications.title')}</p>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={unread === 0}
              onClick={markAllRead}
            >
              {t('shell.notifications.markAllRead')}
            </Button>
            <Hint label={t('shell.notifications.clear')} side="top">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={items.length === 0}
                aria-label={t('shell.notifications.clear')}
                onClick={clearAll}
              >
                <Trash2 />
              </Button>
            </Hint>
          </div>
        </div>
        <ScrollArea
          className="overflow-hidden"
          style={{ maxHeight: 'min(320px, calc(100vh - 140px))' }}
        >
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">
              {t('shell.notifications.empty')}
            </p>
          ) : (
            <div className="flex flex-col p-1">
              {items.map((item) => {
                const Icon =
                  item.kind === 'approval' || (item.kind === 'notice' && item.level === 'error')
                    ? CircleAlert
                    : item.kind === 'notice' && item.level === 'warning'
                      ? TriangleAlert
                      : item.kind === 'notice'
                        ? Bell
                        : CircleCheck
                return (
                  <Button
                    key={item.id}
                    type="button"
                    variant="ghost"
                    className="h-auto w-full justify-start gap-3 whitespace-normal rounded-md px-3 py-2 text-left font-normal"
                    onClick={() => openItem(item)}
                  >
                    <Icon
                      className={
                        item.kind === 'approval'
                          ? 'mt-0.5 size-4 shrink-0 text-destructive'
                          : 'mt-0.5 size-4 shrink-0 text-chart-2'
                      }
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center gap-2 text-[13px] leading-5 text-foreground">
                        <span className="truncate">{item.title}</span>
                        {!item.read ? (
                          <span className="size-1.5 shrink-0 rounded-full bg-primary" />
                        ) : null}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{item.body}</span>
                      <span className="text-[10px] text-muted-foreground/70 tabular-nums">
                        {timeAgo(item.createdAt)}
                      </span>
                    </span>
                  </Button>
                )
              })}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
