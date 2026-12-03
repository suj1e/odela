import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import type { DisplayMessage } from './session-state'

export function UserMessageRail({ messages }: { messages: DisplayMessage[] }): React.JSX.Element | null {
  const { t } = useTranslation()
  const [active, setActive] = useState<string | null>(null)
  const [overflowing, setOverflowing] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const key = messages.map((item) => item.message.id).join(',')

  useEffect(() => {
    const viewport = document.querySelector<HTMLElement>('[data-slot="message-scroller-viewport"]')
    if (!viewport) return

    const update = (): void => {
      const distanceToBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight
      if (distanceToBottom <= 32) {
        setActive(messages.at(-1)?.message.id ?? null)
        return
      }

      const center = viewport.getBoundingClientRect().top + viewport.clientHeight / 2
      let closest: string | null = null
      let distance = Number.POSITIVE_INFINITY
      for (const item of messages) {
        const node = document.getElementById(`user-message-${item.message.id}`)
        if (!node) continue
        const rect = node.getBoundingClientRect()
        const nextDistance = Math.abs((rect.top + rect.bottom) / 2 - center)
        if (nextDistance < distance) {
          distance = nextDistance
          closest = item.message.id
        }
      }
      setActive(closest)
    }

    update()
    viewport.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [key])

  useEffect(() => {
    const list = listRef.current
    const content = contentRef.current
    if (!list || !content) return

    const measure = (): void => {
      setOverflowing(content.scrollHeight > list.clientHeight + 1)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    observer.observe(content)
    return () => observer.disconnect()
  }, [key])

  useEffect(() => {
    if (!overflowing || !active) return
    const list = listRef.current
    const item = list?.querySelector<HTMLElement>('[data-active="true"]')
    if (!list || !item) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    list.scrollTo({
      top: item.offsetTop - (list.clientHeight - item.offsetHeight) / 2,
      behavior: reduced ? 'auto' : 'smooth'
    })
  }, [active, overflowing])

  if (messages.length < 2) return null

  return (
    <nav
      aria-label={t('chat.rail.label')}
      className="absolute top-1/2 right-2 flex max-h-[70%] w-5 -translate-y-1/2 flex-col"
    >
      <div
        ref={listRef}
        className={cn(
          'no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto',
          overflowing ? 'snap-y snap-proximity justify-start' : 'justify-center'
        )}
      >
        <div ref={contentRef} className="flex w-full flex-col items-center gap-1.5">
          {messages.map(({ message }, index) => {
            const preview =
              message.parts
                .filter((part) => part.type === 'text')
                .map((part) => part.text ?? '')
                .join('\n')
                .trim() || t('chat.rail.preview', { index: index + 1 })
            return (
              <HoverCard key={message.id} openDelay={140} closeDelay={80}>
                <HoverCardTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    data-active={active === message.id}
                    aria-current={active === message.id ? 'true' : undefined}
                    aria-label={t('chat.rail.jump', { index: index + 1 })}
                    className="group h-4 w-5 shrink-0 snap-center p-0 hover:bg-transparent"
                    onClick={() => {
                      setActive(message.id)
                      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
                      document
                        .getElementById(`user-message-${message.id}`)
                        ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
                    }}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'h-0.5 w-3 rounded-full transition-[width,background-color,box-shadow] duration-150 group-hover:w-5',
                        active === message.id
                          ? 'bg-foreground shadow-[0_0_6px_var(--foreground)]'
                          : 'bg-muted-foreground/35 group-hover:bg-muted-foreground/60'
                      )}
                    />
                  </Button>
                </HoverCardTrigger>
                <HoverCardContent
                  side="left"
                  align="center"
                  className="w-72 max-w-[min(18rem,calc(100vw-2rem))] p-3 text-xs"
                >
                  <p className="line-clamp-6 whitespace-pre-wrap wrap-break-word text-foreground">
                    {preview}
                  </p>
                  <p className="mt-2 text-[10px] text-muted-foreground">
                    {t('chat.rail.item', { index: index + 1 })}
                  </p>
                </HoverCardContent>
              </HoverCard>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
