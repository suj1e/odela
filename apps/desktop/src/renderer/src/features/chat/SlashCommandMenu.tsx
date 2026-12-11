import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandShortcut
} from '@/components/ui/command'

export interface SlashMenuItem {
  key: string
  value: string
  label: ReactNode
  description?: string
  hint?: string
  group?: string
  run: () => void
}

export function SlashCommandMenu({
  heading,
  items,
  activeIndex,
  onHover,
  empty
}: {
  heading: string
  items: SlashMenuItem[]
  activeIndex: number
  onHover: (index: number) => void
  empty: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const groups: Array<{ heading: string; entries: Array<{ item: SlashMenuItem; index: number }> }> = []
  items.forEach((item, index) => {
    const groupHeading = item.group ?? heading
    const last = groups[groups.length - 1]
    if (!last || last.heading !== groupHeading) groups.push({ heading: groupHeading, entries: [] })
    groups[groups.length - 1].entries.push({ item, index })
  })
  return (
    <div className="mb-2 overflow-hidden rounded-lg border border-border surface-control shadow-lg">
      <Command
        shouldFilter={false}
        aria-label={t('chat.composer.slashMenuLabel')}
        value={items[activeIndex]?.value ?? ''}
        onValueChange={(value) => {
          const index = items.findIndex((item) => item.value === value)
          if (index >= 0) onHover(index)
        }}
      >
        <CommandList className="max-h-[min(300px,45dvh)] overscroll-contain">
          <CommandEmpty>{empty}</CommandEmpty>
          {groups.map((group) => (
            <CommandGroup key={group.heading} heading={group.heading}>
              {group.entries.map(({ item, index }) => (
                <CommandItem
                  key={item.key}
                  value={item.value}
                  onMouseEnter={() => onHover(index)}
                  onSelect={item.run}
                  className="text-xs"
                >
                  {item.label}
                  {item.description ? (
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {item.description}
                    </span>
                  ) : null}
                  {item.hint ? <CommandShortcut>{item.hint}</CommandShortcut> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </div>
  )
}
