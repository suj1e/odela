import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { splitPromptAttachments } from './prompt-attachments'
import { Button } from '@/components/ui/button'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import type { DisplayMessage } from './session-state'

const BAR_BASE = 8
const BAR_ACTIVE = 20
const BAR_STEP = 3

function barWidth(index: number, activeIndex: number): number {
  if (activeIndex < 0) return BAR_BASE
  return Math.max(BAR_BASE, BAR_ACTIVE - BAR_STEP * Math.abs(index - activeIndex))
}

export function UserMessageRail({ messages }: { messages: DisplayMessage[] }): React.JSX.Element | null {
  const { t } = useTranslation()
  const [active, setActive] = useState<string | null>(null)
  const [hovered, setHovered] = useState<number | null>(null)
  const [overflowing, setOverflowing] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const key = messages.map((item) => item.message.id).join(',')

  useEffect(() => {
    const viewport = document.querySelector<HTMLElement>('[data-slot="message-scroller-viewport"]')
    if (!viewport) return

    let frame = 0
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
    const schedule = (): void => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        update()
      })
    }

    update()
    viewport.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      viewport.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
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

  const lensIndex = hovered ?? -1

  return (
    <nav
      aria-label={t('chat.rail.label')}
      className="absolute top-1/2 right-3 flex max-h-[70%] w-5 -translate-y-1/2 flex-col"
      onPointerLeave={() => setHovered(null)}
    >
      <div
        ref={listRef}
        className={cn(
          'no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto',
          overflowing ? 'snap-y snap-proximity justify-start' : 'justify-center'
        )}
      >
        <div ref={contentRef} className="flex w-full flex-col items-end">
          {messages.map(({ message }, index) => {
            const isActive = active === message.id
            const isFocused = hovered !== null ? index === hovered : isActive
            const preview =
              message.parts
                .filter((part) => part.type === 'text')
                .map((part) => splitPromptAttachments(part.text ?? '').text)
                .join('\n')
                .trim() || t('chat.rail.preview', { index: index + 1 })
            return (
              <HoverCard key={message.id} openDelay={140} closeDelay={80}>
                <HoverCardTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    data-active={isActive}
                    aria-current={isActive ? 'true' : undefined}
                    aria-label={t('chat.rail.jump', { index: index + 1 })}
                    className="group h-3 w-5 shrink-0 snap-center justify-end border-0 p-0 hover:bg-transparent"
                    onPointerEnter={() => setHovered(index)}
                    onFocus={() => setHovered(index)}
                    onBlur={() => setHovered(null)}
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
                        'h-0.5 rounded-full transition-[width,background-color] duration-150 motion-reduce:transition-none',
                        isFocused
                          ? 'bg-foreground'
                          : isActive
                            ? 'bg-muted-foreground/60'
                            : 'bg-muted-foreground/30'
                      )}
                      style={{ width: barWidth(index, lensIndex) }}
                    />
                  </Button>
                </HoverCardTrigger>
                <HoverCardContent
                  side="left"
                  align="center"
                  className="w-72 max-w-[min(18rem,calc(100vw-2rem))] p-3 text-xs select-text"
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
