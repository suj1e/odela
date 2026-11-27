import { useEffect, useState } from 'react'
import { Brain, ChevronDown, Cpu, Loader2 } from 'lucide-react'
import type { ModelPickerResult } from '@shared/chat'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export function ModelPicker({
  sessionId,
  model,
  thinking
}: {
  sessionId: string
  model?: string
  thinking?: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState<ModelPickerResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setError(null)
    void window.odela.core
      .modelPicker(sessionId)
      .then((next) => {
        if (active) setResult(next)
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'model picker failed')
      })
    return () => {
      active = false
    }
  }, [open, sessionId])

  const groups = new Map<string, ModelPickerResult['rows']>()
  for (const row of result?.rows ?? []) {
    const rows = groups.get(row.provider) ?? []
    rows.push(row)
    groups.set(row.provider, rows)
  }

  async function choose(provider: string, id: string): Promise<void> {
    setBusy(true)
    try {
      await window.odela.core.setModel(sessionId, `${provider}/${id}`)
      setOpen(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'set model failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 max-w-52 gap-1.5 px-2 text-xs">
            <Cpu className="size-3.5 shrink-0" />
            <span className="truncate">{model || 'Model'}</span>
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" side="top" className="w-80 p-0">
          <Command>
            <CommandInput placeholder="搜索模型…" autoFocus />
            <CommandList className="max-h-72">
              {error ? <p className="p-3 text-xs text-destructive">{error}</p> : null}
              {!result && !error ? (
                <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  加载模型…
                </div>
              ) : null}
              <CommandEmpty>没有匹配的模型。</CommandEmpty>
              {[...groups.entries()].map(([provider, rows]) => (
                <CommandGroup key={provider} heading={provider}>
                  {rows.map((row) => (
                    <CommandItem
                      key={`${provider}/${row.id}`}
                      value={`${provider} ${row.id} ${row.name}`}
                      disabled={busy}
                      onSelect={() => void choose(provider, row.id)}
                    >
                      <span className="min-w-0 flex-1 truncate">{row.name}</span>
                      {row.current ? (
                        <span className="text-[10px] text-muted-foreground">current</span>
                      ) : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <ThinkingPicker
        sessionId={sessionId}
        thinking={thinking}
        levels={result?.thinkingLevels ?? []}
      />
    </>
  )
}

function ThinkingPicker({
  sessionId,
  thinking,
  levels
}: {
  sessionId: string
  thinking?: string
  levels: string[]
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function choose(level: string): Promise<void> {
    try {
      await window.odela.core.setThinking(sessionId, level)
      setOpen(false)
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'set reasoning failed')
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs">
          <Brain className="size-3.5" />
          {thinking || 'auto'}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" side="top" className="w-44 p-1">
        {error ? <p className="px-2 py-1 text-xs text-destructive">{error}</p> : null}
        {(levels.length ? levels : ['off', 'low', 'medium', 'high', 'auto']).map((level) => (
          <button
            key={level}
            type="button"
            className="flex w-full items-center rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent"
            onClick={() => void choose(level)}
          >
            {level}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
