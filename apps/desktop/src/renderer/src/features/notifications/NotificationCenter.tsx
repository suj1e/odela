import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, CheckCheck, CircleAlert, CircleCheck, Trash2, TriangleAlert } from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
        className="w-[min(380px,calc(100vw-24px))] overflow-hidden p-0"
      >
        <div className="flex h-11 items-center gap-2 border-b border-[var(--divider)] px-3">
          <span className="text-[13px] font-semibold">{t('shell.notifications.title')}</span>
          {unread > 0 ? (
            <span className="text-[10px] text-muted-foreground tabular-nums">
              {t('shell.notifications.unread', { count: unread })}
            </span>
          ) : null}
          <div className="ml-auto flex items-center gap-0.5">
            <Hint label={t('shell.notifications.markAllRead')} side="top">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={unread === 0}
                aria-label={t('shell.notifications.markAllRead')}
                className="size-7 text-muted-foreground"
                onClick={markAllRead}
              >
                <CheckCheck className="size-3.5" />
              </Button>
            </Hint>
            <Hint label={t('shell.notifications.clear')} side="top">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={items.length === 0}
                aria-label={t('shell.notifications.clear')}
                className="size-7 text-muted-foreground"
                onClick={clearAll}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </Hint>
          </div>
        </div>
        <div
          className="overflow-y-auto overscroll-contain"
          style={{ maxHeight: 'min(360px, calc(100vh - 128px))' }}
        >
          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
              <span className="flex size-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--divider)] text-muted-foreground">
                <Bell className="size-4" />
              </span>
              <p className="text-xs text-muted-foreground">{t('shell.notifications.empty')}</p>
            </div>
          ) : (
            <div className="flex flex-col">
              {items.map((item) => {
                const Icon =
                  item.kind === 'approval' || (item.kind === 'notice' && item.level === 'error')
                    ? CircleAlert
                    : item.kind === 'notice' && item.level === 'warning'
                      ? TriangleAlert
                      : item.kind === 'notice'
                        ? Bell
                        : CircleCheck
                const tone =
                  item.kind === 'approval' || (item.kind === 'notice' && item.level === 'error')
                    ? 'text-destructive'
                    : item.kind === 'notice' && item.level === 'warning'
                      ? 'text-warning'
                      : item.kind === 'done'
                        ? 'text-success'
                        : 'text-chart-2'
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="group flex w-full items-start gap-2.5 border-b border-[var(--divider)] px-3 py-2.5 text-left transition-colors last:border-b-0 hover:bg-state-hover focus-visible:bg-state-hover focus-visible:outline-none"
                    onClick={() => openItem(item)}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--divider)] bg-[var(--surface-control)]',
                        tone
                      )}
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <NotificationText
                          text={item.title}
                          className="text-[12.5px] font-medium leading-5 text-foreground"
                        />
                        {!item.read ? (
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                        ) : null}
                      </span>
                      {item.body && item.body !== item.title ? (
                        <NotificationText
                          text={item.body}
                          className="mt-0.5 text-[11px] leading-4 text-muted-foreground"
                        />
                      ) : null}
                      <span className="mt-1 block text-[10px] leading-3 text-muted-foreground/70 tabular-nums">
                        {timeAgo(item.createdAt)}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function NotificationText({
  text,
  className
}: {
  text: string
  className?: string
}): React.JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)
  const [overflowing, setOverflowing] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = (): void => setOverflowing(element.scrollWidth > element.clientWidth + 1)
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [text])

  const element = (
    <span ref={ref} className={cn('block truncate', className)}>
      {text}
    </span>
  )
  if (!overflowing) return element
  return (
    <Tooltip>
      <TooltipTrigger asChild>{element}</TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        sideOffset={6}
        collisionPadding={8}
        className="max-w-[min(340px,calc(100vw-32px))] rounded-[var(--radius-control)] px-3 py-2 text-xs font-normal leading-relaxed shadow-lg"
      >
        <span className="block whitespace-pre-wrap break-words">{text}</span>
      </TooltipContent>
    </Tooltip>
  )
}
