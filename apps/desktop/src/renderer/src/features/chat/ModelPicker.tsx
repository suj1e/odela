import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import type { ModelPickerResult, ModelPickerRow } from '@shared/chat'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ModelCompactPanel } from './model-picker/ModelCompactPanel'
import {
  levelLabelKey,
  levelView,
  levelsFor,
  modelKey,
  preferredLevel
} from './model-picker/levels'
import { matchesQuery, shortCodes } from './model-picker/slots'

export function ModelPicker({
  sessionId,
  model,
  thinking
}: {
  sessionId: string
  model?: string
  thinking?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<ModelPickerResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'model' | 'thinking' | null>(null)
  const [chosen, setChosen] = useState<string | undefined>()
  const [perModelLevel, setPerModelLevel] = useState<Record<string, string>>({})
  const [userChosenLevels, setUserChosenLevels] = useState<Set<string>>(() => new Set())
  const [reloadToken, setReloadToken] = useState(0)
  const triggerId = useId()
  const requestSequence = useRef(0)

  useEffect(() => {
    setResult(null)
    setChosen(undefined)
    setPerModelLevel({})
    setUserChosenLevels(new Set())
    setQuery('')
    setError(null)
  }, [sessionId])

  useEffect(() => {
    if (!open) return
    const sequence = ++requestSequence.current
    let active = true
    setLoading(true)
    setError(null)
    void window.odela.core
      .modelPicker(sessionId, '', 500)
      .then((next) => {
        if (!active || sequence !== requestSequence.current) return
        setResult(next)
      })
      .catch((reason: unknown) => {
        if (!active || sequence !== requestSequence.current) return
        setError(reason instanceof Error ? reason.message : t('chat.modelPicker.errors.loadFailed'))
      })
      .finally(() => {
        if (active && sequence === requestSequence.current) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, reloadToken, sessionId])

  const rows = useMemo(() => result?.rows ?? [], [result])
  const codes = useMemo(() => shortCodes(rows), [rows])
  const matchedRows = useMemo(
    () => rows.filter((row) => matchesQuery(row, query)),
    [rows, query]
  )
  const selectedRow =
    rows.find((row) => modelKey(row) === chosen) ??
    rows.find((row) => row.current) ??
    rows.find((row) => {
      const key = modelKey(row)
      return key === model || row.id === model || row.name === model
    })
  const selectedKey = modelKey(selectedRow)
  const selectedLevels = levelsFor(selectedRow)
  const selected = levelView(
    selectedRow,
    selectedKey ? perModelLevel[selectedKey] : undefined,
    Boolean(selectedKey && userChosenLevels.has(selectedKey))
  )
  const modelName =
    selectedRow?.name ?? (model ? model.split('/').at(-1) : t('chat.modelPicker.trigger.defaultModel'))
  const levelLabel = selectedLevels.length > 0 ? selected.level : thinking
  const canReason = selectedRow ? selectedLevels.length > 0 : Boolean(thinking)

  function openChange(next: boolean): void {
    setOpen(next)
    if (next) {
      setQuery('')
      setError(null)
    }
  }

  function levelForRow(row: ModelPickerRow): string | undefined {
    const key = modelKey(row)
    return levelView(
      row,
      key ? perModelLevel[key] : undefined,
      Boolean(key && userChosenLevels.has(key))
    ).level
  }

  async function chooseModel(row: ModelPickerRow): Promise<void> {
    if (busy) return
    const key = modelKey(row)
    if (!key) return
    if (key === selectedKey) {
      setOpen(false)
      return
    }
    const previousKey = selectedKey
    const previousRemembered = perModelLevel[key]
    const nextLevel = preferredLevel(row, perModelLevel[key])
    setBusy('model')
    setError(null)
    setChosen(key)
    let modelChanged = false
    let levelAttempted = false
    try {
      await window.odela.core.setModel(sessionId, key)
      modelChanged = true
      if (nextLevel) {
        setPerModelLevel((current) => ({ ...current, [key]: nextLevel }))
        if (nextLevel !== thinking) {
          levelAttempted = true
          await window.odela.core.setThinking(sessionId, nextLevel)
        }
      }
    } catch (reason) {
      if (!modelChanged) setChosen(previousKey)
      if (levelAttempted) {
        setPerModelLevel((current) => {
          const next = { ...current }
          if (previousRemembered) next[key] = previousRemembered
          else delete next[key]
          return next
        })
      }
      setError(
        modelChanged
          ? t('chat.modelPicker.errors.switchPartial')
          : reason instanceof Error
            ? reason.message
            : t('chat.modelPicker.errors.switchFailed')
      )
    } finally {
      setBusy(null)
    }
  }

  async function commitLevel(level: string): Promise<void> {
    if (busy || !selectedKey || selectedLevels.length === 0) return
    const key = selectedKey
    const previous = perModelLevel[key] ?? selectedRow?.thinkingLevel ?? selectedLevels[0]
    const wasUserChosen = userChosenLevels.has(key)
    setPerModelLevel((current) => ({ ...current, [key]: level }))
    setUserChosenLevels((current) => new Set(current).add(key))
    setBusy('thinking')
    setError(null)
    try {
      await window.odela.core.setThinking(sessionId, level)
    } catch (reason) {
      setPerModelLevel((current) => {
        const next = { ...current }
        if (previous) next[key] = previous
        else delete next[key]
        return next
      })
      if (!wasUserChosen) {
        setUserChosenLevels((current) => {
          const next = new Set(current)
          next.delete(key)
          return next
        })
      }
      setError(reason instanceof Error ? reason.message : t('chat.modelPicker.errors.levelFailed'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>
        <Button
          id={triggerId}
          type="button"
          size="sm"
          variant="outline"
          aria-label={`${t('chat.modelPicker.trigger.ariaModel', { model: modelName })}${
            canReason ? t('chat.modelPicker.trigger.reasoning', { level: t(levelLabelKey(levelLabel)) }) : ''
          }`}
          title={`${modelName}${canReason ? ` · ${t(levelLabelKey(levelLabel))}` : ''}`}
          className="h-7 max-w-64 gap-1.5 rounded-full px-2.5 text-xs"
        >
          <span className="truncate">{modelName}</span>
          {canReason ? (
            <>
              <span className="text-muted-foreground/60" aria-hidden="true">
                ·
              </span>
              <span className="shrink-0 text-[10.5px] font-medium text-muted-foreground">
                {t(levelLabelKey(levelLabel))}
              </span>
            </>
          ) : null}
          <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        className="model-compact-popover w-[368px] max-w-[calc(100vw-2rem)] border-border p-0 shadow-lg"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          document.getElementById(triggerId)?.focus()
        }}
      >
        <ModelCompactPanel
          rows={matchedRows}
          codes={codes}
          query={query}
          selectedKey={selectedKey}
          selectedLevel={selected.level}
          selectedSource={selected.source}
          selectedLevels={selectedLevels}
          total={result?.total ?? rows.length}
          loading={loading}
          error={error}
          busy={busy !== null}
          levelForRow={levelForRow}
          onQueryChange={setQuery}
          onSelect={(row) => void chooseModel(row)}
          onLevelCommit={(level) => void commitLevel(level)}
          onRetry={() => setReloadToken((value) => value + 1)}
        />
      </PopoverContent>
    </Popover>
  )
}
