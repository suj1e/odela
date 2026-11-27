import { ArrowUp, ListOrdered, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export function QueueBar({
  steering,
  followUp,
  onRemove,
  onPromote,
  onClear
}: {
  steering: string[]
  followUp: string[]
  onRemove: (queue: 'steering' | 'followUp', message: string) => void
  onPromote: (message: string) => void
  onClear: () => void
}): React.JSX.Element | null {
  const total = steering.length + followUp.length
  if (total === 0) return null

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground">
          <ListOrdered className="size-3" />
          queue {total}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-1">
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-xs font-medium">Queued</span>
          <Button variant="ghost" size="xs" className="gap-1" onClick={onClear}>
            <Trash2 className="size-3" />
            Clear
          </Button>
        </div>
        {(['steering', 'followUp'] as const).map((queue) => {
          const messages = queue === 'steering' ? steering : followUp
          if (messages.length === 0) return null
          return (
            <div key={queue} className="py-1">
              <p className="px-2 text-[10px] tracking-wide text-muted-foreground uppercase">
                {queue}
              </p>
              {messages.map((message) => (
                <div
                  key={`${queue}-${message}`}
                  className="flex items-center gap-1 rounded-sm px-2 py-1 text-xs hover:bg-accent"
                >
                  <span className="min-w-0 flex-1 truncate">{message}</span>
                  {queue === 'followUp' ? (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="提升"
                      onClick={() => onPromote(message)}
                    >
                      <ArrowUp className="size-3" />
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="移除"
                    onClick={() => onRemove(queue, message)}
                  >
                    <X className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
          )
        })}
      </PopoverContent>
    </Popover>
  )
}
