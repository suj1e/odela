import type { ModelPickerRow } from '@shared/chat'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList
} from '@/components/ui/command'
import { ModelRow } from './ModelRow'
import { ReasoningRail } from './ReasoningRail'

export function ModelPickerPanel({
  rows,
  query,
  setQuery,
  loading,
  error,
  total,
  selectedKey,
  selectedLevel,
  selectedLevels,
  busy,
  onSelect,
  onClear,
  onLevelChange,
  onLevelCommit,
  levelForRow
}: {
  rows: ModelPickerRow[]
  query: string
  setQuery: (value: string) => void
  loading: boolean
  error: string | null
  total: number
  selectedKey?: string
  selectedLevel?: string
  selectedLevels: string[]
  busy: boolean
  onSelect: (row: ModelPickerRow) => void
  onClear: () => void
  onLevelChange: (level: string) => void
  onLevelCommit: (level: string) => void
  levelForRow: (row: ModelPickerRow) => string | undefined
}): React.JSX.Element {
  const groups = new Map<string, ModelPickerRow[]>()
  for (const row of rows) {
    const group = groups.get(row.provider) ?? []
    group.push(row)
    groups.set(row.provider, group)
  }

  return (
    <div className="flex max-h-[min(72vh,560px)] w-[372px] flex-col overflow-hidden">
      <div className="flex items-center justify-between px-3 pt-2.5 pb-1">
        <span className="text-[11px] font-semibold text-muted-foreground">模型</span>
        <span className="text-[10.5px] text-muted-foreground">
          {loading ? '加载中…' : `${rows.length}${total > rows.length ? ` / ${total}` : ''}`}
        </span>
      </div>
      <Command shouldFilter={false} className="min-h-0 flex-1 bg-transparent">
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder="搜索模型"
          autoFocus
          className="h-9 text-xs"
        />
        <CommandList className="max-h-[262px] min-h-0 flex-1 px-1.5 pb-1">
          {loading && rows.length === 0 ? (
            <div className="px-3 py-4 text-xs text-muted-foreground">加载模型…</div>
          ) : null}
          {error ? (
            <div className="p-1">
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </div>
          ) : null}
          {rows.length === 0 && !loading ? (
            <CommandEmpty>
              <span className="block px-2 py-3 text-xs text-muted-foreground">
                {query ? `没有匹配「${query}」的模型` : '暂无模型'}
              </span>
              {query ? (
                <button
                  type="button"
                  className="mx-auto text-xs text-chart-1 hover:underline"
                  onClick={onClear}
                >
                  清除搜索
                </button>
              ) : null}
            </CommandEmpty>
          ) : null}
          {rows.length > 0 ? (
            <div className="px-1">
              {[...groups.entries()].map(([provider, providerRows]) => (
                <CommandGroup key={provider} heading={provider}>
                  {providerRows.map((row) => {
                    const key = `${row.provider}/${row.id}`
                    const selected = key === selectedKey
                    const level = selected ? selectedLevel : levelForRow(row)
                    return (
                      <ModelRow
                        key={key}
                        row={row}
                        levels={row.thinking ?? []}
                        level={level}
                        selected={selected}
                        busy={busy}
                        onSelect={() => onSelect(row)}
                      />
                    )
                  })}
                </CommandGroup>
              ))}
            </div>
          ) : null}
        </CommandList>
      </Command>
      <div className="border-t border-border/60 px-3 pb-2">
        <ReasoningRail
          levels={selectedLevels}
          value={selectedLevel}
          busy={busy}
          onChange={onLevelChange}
          onCommit={onLevelCommit}
        />
      </div>
      <div className="flex items-center justify-between border-t border-border/60 px-3 py-1.5 text-[10px] text-muted-foreground">
        <span>↑↓ 选择 · ↵ 确认</span>
        <span>{query ? '搜索结果' : '全部模型'}</span>
      </div>
    </div>
  )
}
