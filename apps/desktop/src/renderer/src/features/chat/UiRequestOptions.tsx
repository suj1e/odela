import { Check } from 'lucide-react'
import type { WorkspaceUiRequest } from '@shared/protocol'
import { cn } from 'cn'

type UiRequestOption = NonNullable<WorkspaceUiRequest['options']>[number]

export function UiRequestOptions({
  titleId,
  options,
  selected,
  expired,
  onSelect
}: {
  titleId: string
  options: UiRequestOption[]
  selected: string | null
  expired: boolean
  onSelect: (value: string) => void
}): React.JSX.Element {
  return (
    <div
      role="radiogroup"
      aria-labelledby={titleId}
      aria-orientation="vertical"
      className="mt-2.5 flex flex-col gap-1"
    >
      {options.map((option, optionIndex) => {
        const optionSelected = selected === option.value
        return (
          <button
            key={`${option.value}-${optionIndex}`}
            type="button"
            role="radio"
            aria-checked={optionSelected}
            data-value={option.value}
            tabIndex={optionSelected || (selected === null && optionIndex === 0) ? 0 : -1}
            disabled={expired}
            onClick={() => onSelect(option.value)}
            onKeyDown={(event) => {
              const delta =
                event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
              const digit = /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : -1
              if (delta === 0 && digit < 0) return
              event.preventDefault()
              const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(
                '[role="radio"]'
              )
              if (!buttons?.length) return
              if (digit >= buttons.length) return
              const currentIndex = Array.from(buttons).indexOf(event.currentTarget)
              const nextIndex =
                digit >= 0
                  ? digit
                  : selected === null
                    ? delta > 0
                      ? 0
                      : buttons.length - 1
                    : (currentIndex + delta + buttons.length) % buttons.length
              const next = buttons[nextIndex]
              if (!next) return
              next.focus()
              onSelect(next.dataset.value ?? '')
            }}
            className={cn(
              'flex min-h-9 w-full items-center gap-2.5 rounded-lg border px-2.5 text-left text-xs transition-colors outline-none disabled:pointer-events-none disabled:opacity-50',
              optionSelected
                ? 'border-border bg-state-active text-foreground'
                : 'border-transparent text-muted-foreground hover:bg-state-hover hover:text-foreground',
              'focus-visible:border-ring focus-visible:ring-0'
            )}
          >
            <span
              aria-hidden
              className={cn(
                'w-3 shrink-0 font-mono text-[9px]',
                optionSelected ? 'text-[var(--brand-1)]' : 'text-muted-foreground'
              )}
            >
              {optionIndex + 1}
            </span>
            <span className="min-w-0 flex-1 break-words">{option.label}</span>
            {optionSelected ? (
              <Check className="size-3 shrink-0 text-[var(--brand-1)]" aria-hidden />
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
