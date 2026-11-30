import { useEffect, useRef } from 'react'
import { Check, LayoutGrid } from 'lucide-react'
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
import { EffortSlider } from './EffortSlider'
import { type LevelSource, levelLabel, levelsFor, modelKey } from './levels'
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
        <span>模型</span>
        <span>{loading ? '加载中…' : `${total} 个可用${contextLabel ? ` · ${contextLabel}` : ''}`}</span>
      </div>
      {error ? (
        <div className="px-2 pb-1">
          <Alert variant="destructive" className="py-1.5">
            <AlertDescription className="text-[10.5px]">{error}</AlertDescription>
            <AlertAction>
              <Button type="button" size="xs" variant="outline" onClick={onRetry}>
                重试
              </Button>
            </AlertAction>
          </Alert>
        </div>
      ) : null}
      <Command shouldFilter={false} aria-label="模型短列表" className="model-compact-command">
        <CommandList className="model-compact-list">
          {loading && rows.length === 0 ? (
            <div className="model-compact-empty">加载模型…</div>
          ) : null}
          {!loading && rows.length === 0 ? (
            <div className="model-compact-empty">暂无可用模型</div>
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
                  <CommandItem
                    key={key}
                    value={key}
                    disabled={busy}
                    onSelect={() => onSelect(row)}
                    aria-current={selected ? 'true' : undefined}
                    data-compact-selected={selected ? 'true' : undefined}
                    tabIndex={selected ? 0 : -1}
                    title={`${row.name} · ${row.provider}/${row.id}`}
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
                      <span className="model-compact-level">{levelLabel(level)}</span>
                    ) : null}
                    {row.overContext ? (
                      <span
                        className="model-compact-flag"
                        title="当前上下文超过该模型窗口，切换前会先压缩"
                      >
                        !
                      </span>
                    ) : null}
                    {selected ? <Check className="model-compact-check" aria-hidden="true" /> : null}
                  </CommandItem>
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
        <div className="model-compact-effort-note">该模型不支持调节推理等级</div>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="model-compact-browse"
        onClick={onBrowse}
      >
        <LayoutGrid data-icon="inline-start" />
        浏览全部模型
        <span className="model-compact-browse-count">{total}</span>
      </Button>
    </div>
  )
}
