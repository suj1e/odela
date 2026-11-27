import { useEffect, useState } from 'react'
import { Brain, Check, ChevronDown, Loader2 } from 'lucide-react'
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
import { Kbd } from '@/components/ui/kbd'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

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
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState<ModelPickerResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [level, setLevel] = useState(thinking ?? 'auto')

  useEffect(() => {
    setLevel(thinking ?? 'auto')
  }, [thinking])

  useEffect(() => {
    if (!open) return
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
  }, [open, sessionId, thinking])

  const levels = result?.thinkingLevels?.length
    ? result.thinkingLevels
    : ['off', 'low', 'medium', 'high', 'auto']
  const currentIndex = Math.max(0, levels.indexOf(level))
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

  async function commitThinking(next: string): Promise<void> {
    setLevel(next)
    try {
      await window.odela.core.setThinking(sessionId, next)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'set reasoning failed')
    }
  }

  const shortModel = model ? model.split('/').slice(-1)[0] : 'Model'
  const provider = model?.split('/')[0]
  const dot = provider === 'pi' ? 'bg-[#d97757]' : provider === 'omp' ? 'bg-[#8b6cd9]' : 'bg-[#8a867c]'

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 max-w-56 gap-1.5 rounded-full border border-[#e1ddd2] bg-[#fbfaf6] px-2.5 text-xs"
        >
          <span className={`size-2 shrink-0 rounded-full ${dot}`} />
          <span className="truncate">{shortModel}</span>
          <span className="text-[#aaa69b]">· {THINKING_LABELS[level] ?? level}</span>
          <ChevronDown className="size-3 shrink-0 text-[#8a867c]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        className="w-[370px] rounded-2xl border-[#dedbd0] bg-[#fbfaf6] p-3"
      >
        <div className="flex items-center justify-between px-1 pb-2">
          <span className="text-xs font-medium text-[#8a867c]">模型</span>
          <Kbd className="border-[#e1ddd2] bg-[#f4f2ea] text-[10px] text-[#8a867c]">⌘K</Kbd>
        </div>
        <Command className="bg-transparent">
          <CommandInput placeholder="搜索模型…" className="h-8 text-xs" />
          <CommandList className="max-h-64">
            {error ? <p className="p-3 text-xs text-destructive">{error}</p> : null}
            {!result && !error ? (
              <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                加载模型…
              </div>
            ) : null}
            <CommandEmpty>没有匹配的模型。</CommandEmpty>
            {[...groups.entries()].map(([name, rows]) => (
              <CommandGroup key={name} heading={name}>
                {rows.map((row) => (
                  <CommandItem
                    key={`${name}/${row.id}`}
                    value={`${name} ${row.id} ${row.name} ${row.role ?? ''}`}
                    disabled={busy}
                    onSelect={() => void choose(name, row.id)}
                    className="gap-2 rounded-lg px-2 py-2 text-xs data-[selected=true]:bg-[#f0eee6]"
                  >
                    <span
                      className={`size-2 shrink-0 rounded-full ${
                        name === 'pi' ? 'bg-[#d97757]' : 'bg-[#8b6cd9]'
                      }`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-[#25231e]">{row.name}</span>
                      {row.role || row.thinking?.length ? (
                        <span className="block truncate text-[10px] text-[#aaa69b]">
                          {row.role ?? row.thinking?.join(' / ')}
                        </span>
                      ) : null}
                    </span>
                    {row.current ? <Check className="size-3.5 text-[#25231e]" /> : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>

        <div className="mt-2 border-t border-[#e8e4d9] pt-3">
          <div className="flex items-center justify-between text-xs text-[#8a867c]">
            <span className="flex items-center gap-1.5">
              <Brain className="size-3.5" />
              推理强度
            </span>
            <span className="font-medium text-[#5b57c9]">{THINKING_LABELS[level] ?? level}</span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, levels.length - 1)}
            step={1}
            value={currentIndex}
            aria-label="推理强度"
            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full accent-[#5b57c9]"
            style={{
              background: `linear-gradient(90deg, #c9c3ec 0%, #5b57c9 ${
                (currentIndex / Math.max(1, levels.length - 1)) * 100
              }%, #e6e2d7 ${(currentIndex / Math.max(1, levels.length - 1)) * 100}%)`
            }}
            onChange={(event) => setLevel(levels[Number(event.target.value)] ?? level)}
            onPointerUp={() => void commitThinking(level)}
            onKeyUp={() => void commitThinking(level)}
          />
          <div className="mt-1 flex justify-between text-[10px] text-[#aaa69b]">
            <span>低</span>
            <span>中</span>
            <span>高</span>
            <span>极致</span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
