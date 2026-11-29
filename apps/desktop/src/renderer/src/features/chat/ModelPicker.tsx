import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { ModelPickerResult, ModelPickerRow } from '@shared/chat'
import { InputGroupButton } from '@/components/ui/input-group'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ModelPickerPanel } from './model-picker/ModelPickerPanel'
import { ReasoningRing } from './model-picker/ReasoningRing'
import { levelLabel, levelsFor, modelKey, preferredLevel } from './model-picker/levels'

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
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<ModelPickerResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'model' | 'thinking' | null>(null)
  const [chosen, setChosen] = useState<string | undefined>()
  const [selectedSnapshot, setSelectedSnapshot] = useState<ModelPickerRow | undefined>()
  const [perModelLevel, setPerModelLevel] = useState<Record<string, string>>({})
  const requestSequence = useRef(0)
  const lastSession = useRef<string | undefined>(undefined)

  useEffect(() => {
    setResult(null)
    setChosen(undefined)
    setSelectedSnapshot(undefined)
    setPerModelLevel({})
    setQuery('')
    setError(null)
    lastSession.current = undefined
  }, [sessionId])

  useEffect(() => {
    if (!open && lastSession.current === sessionId) return
    lastSession.current = sessionId
    const sequence = ++requestSequence.current
    let active = true
    const timer = setTimeout(() => {
      setLoading(true)
      setError(null)
      void window.odela.core
        .modelPicker(sessionId, query, 500)
        .then((next) => {
          if (!active || sequence !== requestSequence.current) return
          setResult(next)
        })
        .catch((reason: unknown) => {
          if (!active || sequence !== requestSequence.current) return
          setError(reason instanceof Error ? reason.message : '模型加载失败')
        })
        .finally(() => {
          if (active && sequence === requestSequence.current) setLoading(false)
        })
    }, query ? 220 : 0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [open, query, sessionId])

  const rows = result?.rows ?? []
  const matchedRow = rows.find((row) => {
    const key = modelKey(row)
    return key === chosen || key === model
  })
  const currentRow = matchedRow ?? (!chosen ? rows.find((row) => row.current) : undefined)

  useEffect(() => {
    if (currentRow) setSelectedSnapshot(currentRow)
  }, [currentRow])

  const selectedRow = selectedSnapshot ?? currentRow
  const selectedKey = modelKey(selectedRow) ?? chosen ?? model
  const selectedLevels = levelsFor(selectedRow)
  const currentLevel = preferredLevel(selectedRow, selectedKey ? perModelLevel[selectedKey] : undefined)
  const modelName = selectedRow?.name ?? (model ? model.split('/').at(-1) : '模型')
  const canReason = selectedLevels.length > 0

  function openChange(next: boolean): void {
    setOpen(next)
    if (next) {
      setQuery('')
      setError(null)
    }
  }

  async function chooseModel(row: ModelPickerRow): Promise<void> {
    if (busy) return
    const key = `${row.provider}/${row.id}`
    const remembered = perModelLevel[key]
    const nextLevel = preferredLevel(row, remembered)
    setBusy('model')
    setError(null)
    try {
      await window.odela.core.setModel(sessionId, key)
      setChosen(key)
      setSelectedSnapshot(row)
      if (nextLevel) {
        setPerModelLevel((current) => ({ ...current, [key]: nextLevel }))
        if (nextLevel !== thinking) {
          await window.odela.core.setThinking(sessionId, nextLevel)
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '模型切换失败')
    } finally {
      setBusy(null)
    }
  }

  function changeLevel(level: string): void {
    if (!selectedKey) return
    setPerModelLevel((current) => ({ ...current, [selectedKey]: level }))
  }

  async function commitLevel(level: string): Promise<void> {
    if (busy || !selectedKey || selectedLevels.length === 0) return
    const previous = perModelLevel[selectedKey] ?? selectedRow?.thinkingLevel ?? selectedLevels[0]
    changeLevel(level)
    setBusy('thinking')
    setError(null)
    try {
      await window.odela.core.setThinking(sessionId, level)
    } catch (reason) {
      setPerModelLevel((current) => {
        const next = { ...current }
        if (previous) next[selectedKey] = previous
        else delete next[selectedKey]
        return next
      })
      setError(reason instanceof Error ? reason.message : '推理等级切换失败')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>
        <InputGroupButton
          type="button"
          size="sm"
          variant="outline"
          aria-label={`模型：${modelName}${canReason ? `，推理：${levelLabel(currentLevel)}` : ''}`}
          title={modelName}
          className="max-w-56 gap-1.5 rounded-full px-2.5 text-xs"
        >
          <span className="truncate">{modelName}</span>
          {canReason ? (
            <ReasoningRing levels={selectedLevels} level={currentLevel} className="size-3.5 shrink-0 text-chart-1" />
          ) : null}
          <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
        </InputGroupButton>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={8} className="w-[372px] border-border p-0 shadow-xl">
        <ModelPickerPanel
          rows={rows}
          query={query}
          setQuery={setQuery}
          loading={loading}
          error={error}
          total={result?.total ?? rows.length}
          selectedKey={selectedKey}
          selectedLevel={currentLevel}
          selectedLevels={selectedLevels}
          busy={busy !== null}
          onSelect={(row) => void chooseModel(row)}
          onClear={() => setQuery('')}
          onLevelChange={changeLevel}
          onLevelCommit={(level) => void commitLevel(level)}
          levelForRow={(row) => preferredLevel(row, perModelLevel[`${row.provider}/${row.id}`])}
        />
      </PopoverContent>
    </Popover>
  )
}
