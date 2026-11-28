import { useEffect, useState } from 'react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import type { DisplayMessage } from './session-state'

export function UserMessageRail({ messages }: { messages: DisplayMessage[] }): React.JSX.Element | null {
  const [active, setActive] = useState<string | null>(null)
  const key = messages.map((item) => item.message.id).join(',')

  useEffect(() => {
    const viewport = document.querySelector<HTMLElement>('[data-slot="message-scroller-viewport"]')
    if (!viewport) return

    const update = (): void => {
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

  if (messages.length < 2) return null

  return (
    <nav
      aria-label="用户消息导航"
      className="absolute top-1/2 right-2 flex -translate-y-1/2 flex-col items-center gap-1.5"
    >
      {messages.map(({ message }, index) => (
        <Button
          key={message.id}
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`跳到第 ${index + 1} 条用户消息`}
          title={message.parts.find((part) => part.type === 'text')?.text ?? `用户消息 ${index + 1}`}
          className="h-3 w-5 p-0 hover:bg-transparent"
          onClick={() => {
            setActive(message.id)
            document
              .getElementById(`user-message-${message.id}`)
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }}
        >
          <span
            aria-hidden
            className={cn(
              'h-0.5 w-3 rounded-full transition-colors',
              active === message.id
                ? 'bg-foreground'
                : 'bg-muted-foreground/35 hover:bg-muted-foreground/70'
            )}
          />
        </Button>
      ))}
    </nav>
  )
}
