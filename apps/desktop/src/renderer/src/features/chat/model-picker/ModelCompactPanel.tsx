import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { cn } from 'cn'
import type { ModelPickerRow } from '@shared/chat'
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@/components/ui/input-group'
import { EffortSlider } from './EffortSlider'
import { highestLevel, type LevelSource, levelLabelKey, modelKey } from './levels'
import './model-picker.css'

export function ModelCompactPanel({
  rows,
  query,
  selectedKey,
  selectedLevel,
  selectedSource,
  selectedLevels,
  total,
  loading,
  error,
  busy,
  onQueryChange,
  onSelect,
  onLevelCommit,
  onRetry
}: {
  rows: ModelPickerRow[]
  query: string
  selectedKey?: string
  selectedLevel?: string
  selectedSource: LevelSource
  selectedLevels: string[]
  total: number
  loading: boolean
  error: string | null
  busy: boolean
  onQueryChange: (query: string) => void
  onSelect: (row: ModelPickerRow) => void
  onLevelCommit: (level: string) => void
  onRetry: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const listRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (loading) return
    const list = listRef.current
    if (!list) return
    const frame = requestAnimationFrame(() => {
      const target = list.querySelector<HTMLElement>('[data-compact-selected="true"]')
      target?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [loading, selectedKey, rows])

  const searching = query.trim().length > 0
  let visibleRows = searching || expanded ? rows : rows.slice(0, 8)
  if (!searching && !expanded && selectedKey) {
    const selected = rows.find((row) => modelKey(row) === selectedKey)
    if (selected && !visibleRows.some((row) => modelKey(row) === selectedKey)) {
      visibleRows = [selected, ...visibleRows.slice(0, 7)]
    }
  }
  const moreCount = rows.length - visibleRows.length

  return (
    <div className="model-compact-panel flex max-h-[min(560px,70vh)] flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-3 px-3 pt-2.5 pb-1.5 text-xs font-semibold text-muted-foreground tabular-nums">
        <span>{t('chat.modelPicker.compact.model')}</span>
        <span>
          {loading ? t('chat.modelPicker.compact.loading') : t('chat.modelPicker.compact.available', { count: total })}
        </span>
      </div>
      <Command
        shouldFilter={false}
        aria-label={t('chat.modelPicker.compact.listLabel')}
        className="h-auto min-h-0 overflow-hidden"
      >
        <div className="shrink-0 px-2 pb-1.5">
          <InputGroup className="h-8 rounded-[var(--radius-control)] !bg-transparent">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder={t('chat.modelPicker.dialog.searchPlaceholder')}
              aria-label={t('chat.modelPicker.dialog.searchLabel')}
              autoFocus
              className="text-xs"
            />
            {query ? (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label={t('chat.modelPicker.dialog.clearSearch')}
                  onClick={() => onQueryChange('')}
                >
                  <X />
                </InputGroupButton>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
        </div>
        {error ? (
          <div className="shrink-0 px-2 pb-1">
            <Alert variant="destructive" className="py-1.5">
              <AlertDescription className="text-[10.5px]">{error}</AlertDescription>
              <AlertAction>
                <Button type="button" size="xs" variant="outline" onClick={onRetry}>
                  {t('chat.actions.retry')}
                </Button>
              </AlertAction>
            </Alert>
          </div>
        ) : null}
        <CommandList ref={listRef} className="model-compact-list px-1.5 pb-1.5">
          {loading && rows.length === 0 ? (
            <div className="px-2 py-6 text-center text-xs text-muted-foreground">
              {t('chat.modelPicker.compact.loadingModels')}
            </div>
          ) : null}
          {!loading && !error && rows.length === 0 ? (
            <div className="px-2 py-6 text-center text-xs text-muted-foreground">
              {searching
                ? t('chat.modelPicker.dialog.noMatch', { query })
                : t('chat.modelPicker.compact.empty')}
            </div>
          ) : null}
          {rows.length > 0 ? (
            <CommandGroup>
              {visibleRows.map((row) => {
                const key = modelKey(row)
                const selected = key === selectedKey
                const level = highestLevel(row)
                const hasLevels = Boolean(level)
                return (
                  <CommandItem
                    key={key}
                    value={key}
                    title={`${row.name} · ${row.provider}/${row.id}${
                      row.overContext ? ` · ${t('chat.modelPicker.compact.overContextTitle')}` : ''
                    }`}
                    disabled={busy}
                    onSelect={() => onSelect(row)}
                    aria-current={selected ? 'true' : undefined}
                    data-compact-selected={selected ? 'true' : undefined}
                    className={cn('model-compact-row', selected && 'bg-primary/10')}
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                    {hasLevels ? (
                      <span className="shrink-0 text-[11px] font-semibold text-chart-1 whitespace-nowrap">
                        {t(levelLabelKey(level))}
                      </span>
                    ) : null}
                    {row.overContext ? (
                      <span className="model-compact-flag" aria-hidden="true">
                        !
                      </span>
                    ) : null}
                    {selected ? (
                      <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    ) : null}
                  </CommandItem>
                )
              })}
              {!searching && !expanded && moreCount > 0 ? (
                <CommandItem
                  value="__more_models__"
                  onSelect={() => setExpanded(true)}
                  className="model-compact-more"
                >
                  <span>{t('chat.modelPicker.compact.more', { count: moreCount })}</span>
                  <ChevronDown aria-hidden="true" />
                </CommandItem>
              ) : null}
            </CommandGroup>
          ) : null}
        </CommandList>
      </Command>
      {selectedLevels.length > 0 ? (
        <div className="model-compact-effort">
          <EffortSlider
            compact
            levels={selectedLevels}
            value={selectedLevel}
            source={selectedSource}
            busy={busy}
            editable={Boolean(selectedKey)}
            onCommit={onLevelCommit}
          />
        </div>
      ) : (
        <div className="model-compact-effort-note">{t('chat.modelPicker.compact.unsupported')}</div>
      )}
    </div>
  )
}
