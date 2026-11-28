import { useEffect, useState } from 'react'
import { ChevronDown, Loader2 } from 'lucide-react'
import type { ModelPickerResult } from '@shared/chat'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  InputGroupButton
} from '@/components/ui/input-group'
import { cn } from 'cn'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'

const THINKING_LABELS: Record<string, string> = {
  off: '低',
  minimal: '低',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极致',
  max: '极致',
  auto: 'Auto'
}

export function ModelPicker({
  sessionId,
  model,
  thinking
}: {
  sessionId: string
  model?: string
  thinking?: string
}): React.JSX.Element {
  const [modelOpen, setModelOpen] = useState(false)
  const [thinkingOpen, setThinkingOpen] = useState(false)
  const [result, setResult] = useState<ModelPickerResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [level, setLevel] = useState(thinking ?? 'auto')

  useEffect(() => {
    setLevel(thinking ?? 'auto')
  }, [thinking])

  useEffect(() => {
    if (!modelOpen && !thinkingOpen) return
    let active = true
    setError(null)
    void window.odela.core
      .modelPicker(sessionId)
      .then((next) => {
        if (!active) return
        setResult(next)
        setLevel(next.thinkingLevel || thinking || 'auto')
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'model picker failed')
      })
    return () => {
      active = false
    }
  }, [modelOpen, thinkingOpen, sessionId, thinking])

  const levels = result?.thinkingLevels?.length
    ? result.thinkingLevels
    : ['off', 'low', 'medium', 'high', 'auto']
  const groups = new Map<string, ModelPickerResult['rows']>()
  for (const row of result?.rows ?? []) {
    const rows = groups.get(row.provider) ?? []
    rows.push(row)
    groups.set(row.provider, rows)
  }

  const rowsWithProvider = [...groups.entries()].flatMap(([provider, rows]) =>
    rows.map((row) => ({ provider, row }))
  )
  const modelRow = model
    ? rowsWithProvider.find(
        ({ provider, row }) =>
          model === `${provider}/${row.id}` ||
          model === row.id ||
          model === row.name ||
          row.id.split('/').slice(-1)[0] === model
      )
    : undefined
  const currentRow = modelRow?.row ?? result?.rows.find((row) => row.current)
  const selected = modelRow
    ? `${modelRow.provider}/${modelRow.row.id}`
    : model ?? (currentRow ? `${currentRow.provider}/${currentRow.id}` : undefined)
  const shortModel = currentRow?.name ?? (model ? model.split('/').slice(-1)[0] : 'Model')
  const provider = model?.split('/')[0] ?? currentRow?.provider
  const dot =
    provider === 'pi' ? 'bg-chart-3' : provider === 'omp' ? 'bg-chart-1' : 'bg-muted-foreground/60'

  async function choose(provider: string, id: string): Promise<void> {
    setBusy(true)
    try {
      await window.odela.core.setModel(sessionId, `${provider}/${id}`)
      setModelOpen(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'set model failed')
    } finally {
      setBusy(false)
    }
  }

  function chooseValue(value: string): void {
    for (const [provider, rows] of groups) {
      const row = rows.find((item) => `${provider}/${item.id}` === value)
      if (row) {
        void choose(provider, row.id)
        return
      }
    }
  }

  async function commitThinking(next: string): Promise<void> {
    setLevel(next)
    try {
      await window.odela.core.setThinking(sessionId, next)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'set reasoning failed')
    }
  }

  return (
    <div className="flex items-center gap-1">
      <DropdownMenu open={modelOpen} onOpenChange={setModelOpen}>
        <DropdownMenuTrigger asChild>
          <InputGroupButton
            type="button"
            size="sm"
            variant="outline"
            aria-label={`模型：${shortModel}`}
            className="max-w-48 gap-1.5 rounded-full px-2.5 text-xs"
          >
            <span className={cn('size-2 shrink-0 rounded-full', dot)} />
            <span className="truncate">{shortModel}</span>
            <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
          </InputGroupButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="w-64">
          {error ? (
            <div className="p-1">
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </div>
          ) : null}
          {!result && !error ? (
            <div className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              加载模型…
            </div>
          ) : null}
          <DropdownMenuRadioGroup value={selected} onValueChange={chooseValue}>
            {[...groups.entries()].map(([name, rows], index) => (
              <DropdownMenuGroup key={name}>
                {index > 0 ? <DropdownMenuSeparator /> : null}
                <DropdownMenuLabel>{name}</DropdownMenuLabel>
                {rows.map((row) => (
                  <DropdownMenuRadioItem
                    key={`${name}/${row.id}`}
                    value={`${name}/${row.id}`}
                    disabled={busy}
                  >
                    {row.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu open={thinkingOpen} onOpenChange={setThinkingOpen}>
        <DropdownMenuTrigger asChild>
          <InputGroupButton
            type="button"
            size="sm"
            variant="outline"
            className="gap-1 rounded-full px-2.5 text-xs"
            aria-label={`推理强度：${THINKING_LABELS[level] ?? level}`}
          >
            <span className="text-muted-foreground">推理</span>
            <span>{THINKING_LABELS[level] ?? level}</span>
            <ChevronDown data-icon="inline-end" />
          </InputGroupButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="w-40">
          <DropdownMenuGroup>
            <DropdownMenuLabel>推理强度</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={level} onValueChange={(next) => void commitThinking(next)}>
              {levels.map((value) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {THINKING_LABELS[value] ?? value}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
