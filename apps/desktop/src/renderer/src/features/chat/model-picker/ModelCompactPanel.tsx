import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, LayoutGrid } from 'lucide-react'
import { cn } from 'cn'
import { Hint } from '@/features/hints/Hint'
import type { ModelPickerRow } from '@shared/chat'
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { EffortSlider } from './EffortSlider'
import { type LevelSource, levelLabelKey, levelsFor, modelKey } from './levels'
import { providerColor } from './slots'

export function ModelCompactPanel({
  rows,
  codes,
  selectedKey,
  selectedLevel,
  selectedSource,
  selectedLevels,
  contextLabel,
  total,
  loading,
  error,
  busy,
  levelForRow,
  onSelect,
  onLevelCommit,
  onBrowse,
  onRetry
}: {
  rows: ModelPickerRow[]
  codes: Map<string, string>
  selectedKey?: string
  selectedLevel?: string
  selectedSource: LevelSource
  selectedLevels: string[]
  contextLabel?: string
  total: number
  loading: boolean
  error: string | null
  busy: boolean
  levelForRow: (row: ModelPickerRow) => string | undefined
  onSelect: (row: ModelPickerRow) => void
  onLevelCommit: (level: string) => void
  onBrowse: () => void
  onRetry: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (loading) return
    const panel = panelRef.current
    if (!panel) return
    const frame = requestAnimationFrame(() => {
      const target =
        panel.querySelector<HTMLElement>('[data-compact-selected="true"]') ??
        panel.querySelector<HTMLElement>('[data-slot="command-item"]')
      target?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [loading, selectedKey, rows.length])

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="model-compact-panel"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        if (!(event.target as HTMLElement).closest('[data-slot="command-item"]')) return
        requestAnimationFrame(() => {
          panelRef.current
            ?.querySelector<HTMLElement>('[data-slot="command-item"][data-selected="true"]')
            ?.focus()
        })
      }}
    >
      <div className="model-compact-head">
        <span>{t('chat.modelPicker.compact.model')}</span>
        <span>
          {loading
            ? t('chat.modelPicker.compact.loading')
            : `${t('chat.modelPicker.compact.available', { count: total })}${
                contextLabel ? ` · ${contextLabel}` : ''
              }`}
        </span>
      </div>
      {error ? (
        <div className="px-2 pb-1">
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
      <Command shouldFilter={false} aria-label={t('chat.modelPicker.compact.listLabel')} className="model-compact-command">
        <CommandList className="model-compact-list">
          {loading && rows.length === 0 ? (
            <div className="model-compact-empty">{t('chat.modelPicker.compact.loadingModels')}</div>
          ) : null}
          {!loading && rows.length === 0 ? (
            <div className="model-compact-empty">{t('chat.modelPicker.compact.empty')}</div>
          ) : null}
          {rows.length > 0 ? (
            <CommandGroup>
              {rows.map((row) => {
                const key = modelKey(row)
                const selected = key === selectedKey
                const color = providerColor(row.provider)
                const level = levelForRow(row)
                const hasLevels = levelsFor(row).length > 0
                return (
                  <Hint
                    key={key}
                    label={`${row.name} · ${row.provider}/${row.id}${
                      row.overContext ? ` · ${t('chat.modelPicker.compact.overContextTitle')}` : ''
                    }`}
                  >
                    <CommandItem
                      value={key}
                      disabled={busy}
                      onSelect={() => onSelect(row)}
                      aria-current={selected ? 'true' : undefined}
                      data-compact-selected={selected ? 'true' : undefined}
                      tabIndex={selected ? 0 : -1}
                      className={cn('model-compact-row', selected && 'is-selected')}
                    >
                    <span
                      className="model-compact-code"
                      style={{ '--cell-color': color.css } as React.CSSProperties}
                      aria-hidden="true"
                    >
                      {key ? codes.get(key) : '??'}
                    </span>
                    <span className="model-compact-name">{row.name}</span>
                    {hasLevels ? (
                      <span className="model-compact-level">{t(levelLabelKey(level))}</span>
                    ) : null}
                      {row.overContext ? (
                        <span className="model-compact-flag">!</span>
                      ) : null}
                      {selected ? <Check className="model-compact-check" aria-hidden="true" /> : null}
                    </CommandItem>
                  </Hint>
                )
              })}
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
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="model-compact-browse"
        onClick={onBrowse}
      >
        <LayoutGrid data-icon="inline-start" />
        {t('chat.modelPicker.compact.browseAll')}
        <span className="model-compact-browse-count">{total}</span>
      </Button>
    </div>
  )
}
