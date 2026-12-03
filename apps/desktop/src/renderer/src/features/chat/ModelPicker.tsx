import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Search, X } from 'lucide-react'
import type { ModelPickerResult, ModelPickerRow } from '@shared/chat'
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle
} from '@/components/ui/dialog'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Hint } from '@/features/hints/Hint'
import { LevelRing } from './model-picker/LevelRing'
import { ModelCompactPanel } from './model-picker/ModelCompactPanel'
import { ModelGrid } from './model-picker/ModelGrid'
import { ModelPickerOverflowList } from './model-picker/ModelPickerOverflowList'
import { ModelDetail } from './model-picker/ModelDetail'
import { ModelPickerEffects, type ModelPickerEffectsHandle } from './model-picker/ModelPickerEffects'
import {
  LEVEL_ORDER,
  levelLabelKey,
  levelView,
  levelsFor,
  modelKey,
  preferredLevel
} from './model-picker/levels'
import { formatContextWindow } from './model-picker/format'
import { buildSlotTable, matchesQuery, providerColor, shortCodes } from './model-picker/slots'

export function ModelPicker({
  sessionId,
  model,
  thinking,
  contextWindow
}: {
  sessionId: string
  model?: string
  thinking?: string
  contextWindow?: number
}): React.JSX.Element {
  const { t } = useTranslation()
  const [compactOpen, setCompactOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<ModelPickerResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'model' | 'thinking' | null>(null)
  const [chosen, setChosen] = useState<string | undefined>()
  const [perModelLevel, setPerModelLevel] = useState<Record<string, string>>({})
  const [userChosenLevels, setUserChosenLevels] = useState<Set<string>>(() => new Set())
  const [hoveredKey, setHoveredKey] = useState<string | undefined>()
  const [reloadToken, setReloadToken] = useState(0)
  const effectsRef = useRef<ModelPickerEffectsHandle | null>(null)
  const triggerId = useId()
  const requestSequence = useRef(0)
  const pickerOpen = compactOpen || dialogOpen

  useEffect(() => {
    setResult(null)
    setChosen(undefined)
    setPerModelLevel({})
    setUserChosenLevels(new Set())
    setQuery('')
    setError(null)
    setHoveredKey(undefined)
  }, [sessionId])

  useEffect(() => {
    if (!pickerOpen) return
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
  }, [pickerOpen, reloadToken, sessionId])

  const rows = useMemo(() => result?.rows ?? [], [result])
  const table = useMemo(() => buildSlotTable(rows), [rows])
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
  const hoveredRow = hoveredKey ? rows.find((row) => modelKey(row) === hoveredKey) : undefined
  const detailRow = hoveredRow ?? selectedRow ?? rows[0]
  const detailKey = modelKey(detailRow)
  const detailSelected = Boolean(detailKey && detailKey === selectedKey)
  const detail = levelView(
    detailRow,
    detailKey ? perModelLevel[detailKey] : undefined,
    Boolean(detailKey && userChosenLevels.has(detailKey))
  )
  const detailLevels = levelsFor(detailRow)
  const modelName =
    selectedRow?.name ?? (model ? model.split('/').at(-1) : t('chat.modelPicker.trigger.defaultModel'))
  const canReason = selectedRow ? selectedLevels.length > 0 : Boolean(thinking)
  const chipLevel = selectedRow ? selected.level : thinking
  const contextLabel = formatContextWindow(contextWindow)
  const ringLevels = selectedLevels.length > 0 ? selectedLevels : thinking ? [...LEVEL_ORDER] : []
  const overflowMatches = query ? table.overflow.filter((row) => matchesQuery(row, query)) : []
  const compactRows = useMemo(() => {
    const shortlist = rows.slice(0, 8)
    if (!selectedRow) return shortlist
    if (shortlist.some((row) => modelKey(row) === selectedKey)) return shortlist
    shortlist[shortlist.length - 1] = selectedRow
    return shortlist
  }, [rows, selectedRow, selectedKey])

  function prepareSurface(): void {
    setQuery('')
    setError(null)
    setHoveredKey(undefined)
  }

  function compactOpenChange(next: boolean): void {
    setCompactOpen(next)
    if (next) prepareSurface()
  }

  function dialogOpenChange(next: boolean): void {
    setDialogOpen(next)
    if (next) prepareSurface()
  }

  function browseAll(): void {
    setCompactOpen(false)
    setDialogOpen(true)
    prepareSurface()
    if (error || rows.length === 0) setReloadToken((value) => value + 1)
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
      setHoveredKey(undefined)
      return
    }
    const previousKey = selectedKey
    const previousRemembered = perModelLevel[key]
    const nextLevel = preferredLevel(row, perModelLevel[key])
    setBusy('model')
    setError(null)
    setChosen(key)
    setHoveredKey(undefined)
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

  const triggerHint = `${modelName}${
    canReason
      ? t('chat.modelPicker.trigger.titleReasoning', { level: t(levelLabelKey(chipLevel)) })
      : ''
  }${contextLabel ? t('chat.modelPicker.trigger.titleContext', { context: contextLabel }) : ''}`

  const trigger = (
    <InputGroupButton
      id={triggerId}
      type="button"
      size="sm"
      variant="outline"
      aria-label={`${t('chat.modelPicker.trigger.ariaModel', { model: modelName })}${
        canReason
          ? t('chat.modelPicker.trigger.reasoning', { level: t(levelLabelKey(chipLevel)) })
          : ''
      }${contextLabel ? t('chat.modelPicker.trigger.context', { context: contextLabel }) : ''}`}
      className="max-w-64 gap-1.5 rounded-full px-2.5 text-xs"
    >
      <span className="truncate">{modelName}</span>
      {canReason || contextLabel ? (
        <>
          <span className="text-muted-foreground/60" aria-hidden="true">
            ·
          </span>
          {canReason ? (
            <span className="model-picker-level-ring-wrap">
              <LevelRing levels={ringLevels} level={chipLevel} />
            </span>
          ) : null}
          {contextLabel ? (
            <span className="shrink-0 text-[9.5px] font-medium text-muted-foreground">
              {contextLabel}
            </span>
          ) : null}
        </>
      ) : null}
      <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
    </InputGroupButton>
  )

  return (
    <>
      <Popover open={compactOpen} onOpenChange={compactOpenChange}>
        <Hint label={triggerHint}>
          <span className="inline-flex min-w-0">
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          </span>
        </Hint>
        <PopoverContent
          side="top"
          align="end"
          sideOffset={8}
          className="model-compact-popover w-[332px] border-border p-0 shadow-xl"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const target =
              document.querySelector<HTMLElement>('[data-compact-selected="true"]') ??
              document.querySelector<HTMLElement>('.model-compact-panel')
            target?.focus()
          }}
        >
          <ModelCompactPanel
            rows={compactRows}
            codes={codes}
            selectedKey={selectedKey}
            selectedLevel={selected.level}
            selectedSource={selected.source}
            selectedLevels={selectedLevels}
            contextLabel={contextLabel}
            total={result?.total ?? rows.length}
            loading={loading}
            error={error}
            busy={busy !== null}
            levelForRow={levelForRow}
            onSelect={(row) => void chooseModel(row)}
            onLevelCommit={(level) => void commitLevel(level)}
            onBrowse={browseAll}
            onRetry={() => setReloadToken((value) => value + 1)}
          />
        </PopoverContent>
      </Popover>
      <Dialog open={dialogOpen} onOpenChange={dialogOpenChange}>
      <DialogContent
        showCloseButton
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          document.getElementById(triggerId)?.focus()
        }}
        className="model-picker-dialog w-[min(1040px,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden p-0 sm:max-w-[1040px]"
      >
        <ModelPickerEffects apiRef={effectsRef} />
        <div className="model-picker-content">
          <header className="model-picker-header">
            <div className="min-w-0">
              <DialogTitle className="text-base">{t('chat.modelPicker.dialog.title')}</DialogTitle>
              <DialogDescription className="mt-0.5 text-[11px]">
                {t('chat.modelPicker.dialog.description')}
              </DialogDescription>
            </div>
            <div className="model-picker-search">
              <InputGroup className="h-9">
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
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
                      onClick={() => setQuery('')}
                    >
                      <X />
                    </InputGroupButton>
                  </InputGroupAddon>
                ) : null}
              </InputGroup>
            </div>
            <div className="model-picker-count">
              {loading
                ? t('chat.modelPicker.compact.loading')
                : `${t(
                    query
                      ? 'chat.modelPicker.dialog.countOf'
                      : 'chat.modelPicker.dialog.count',
                    query
                      ? { matched: matchedRows.length, total: rows.length }
                      : { matched: matchedRows.length }
                  )}${
                    (result?.total ?? rows.length) > rows.length
                      ? t('chat.modelPicker.dialog.countTotal', { total: result?.total })
                      : ''
                  }`}
            </div>
          </header>

          {error ? (
            <div className="px-4">
              <Alert variant="destructive" className="py-2">
                <AlertDescription className="text-xs">{error}</AlertDescription>
                <AlertAction>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setReloadToken((value) => value + 1)}
                  >
                    {t('chat.actions.retry')}
                  </Button>
                </AlertAction>
              </Alert>
            </div>
          ) : null}

          <div className="model-picker-table" data-loading={loading ? 'true' : undefined}>
            <ModelGrid
              table={table}
              rows={rows}
              selectedKey={selectedKey}
              hoveredKey={hoveredKey}
              query={query}
              busy={busy !== null}
              effectsRef={effectsRef}
              onHover={(row) => setHoveredKey(modelKey(row))}
              onSelect={(row) => void chooseModel(row)}
              onClose={() => dialogOpenChange(false)}
            />
            {loading && rows.length === 0 ? (
              <div className="model-picker-no-match">{t('chat.modelPicker.dialog.loadingModels')}</div>
            ) : null}
            {query && matchedRows.length === 0 && rows.length > 0 ? (
              <div className="model-picker-no-match">
                {t('chat.modelPicker.dialog.noMatch', { query })}
              </div>
            ) : null}
            {table.overflow.length > 0 ? (
              <div className="model-picker-overflow">
                {t('chat.modelPicker.dialog.overflowAll', {
                  shown: table.bySlot.filter(Boolean).length
                })}
              </div>
            ) : (result?.total ?? 0) > rows.length ? (
              <div className="model-picker-overflow">
                {t('chat.modelPicker.dialog.overflowPartial', { count: rows.length })}
              </div>
            ) : null}
            {overflowMatches.length > 0 ? (
              <ModelPickerOverflowList
                rows={overflowMatches}
                codes={codes}
                selectedKey={selectedKey}
                onChoose={(row) => void chooseModel(row)}
              />
            ) : null}
          </div>

          <ModelDetail
            key={detailKey}
            row={detailRow}
            code={detailKey ? codes.get(detailKey) : undefined}
            color={detailRow ? providerColor(detailRow.provider) : undefined}
            selected={detailSelected}
            level={detail.level}
            source={detail.source}
            levels={detailLevels}
            contextLabel={contextLabel}
            busy={busy !== null}
            onLevelCommit={(level) => void commitLevel(level)}
          />

          <footer className="model-picker-footer">
            <span className="model-picker-hints">{t('chat.modelPicker.dialog.hints')}</span>
            {table.overflow.length > 0 ? (
              <span className="model-picker-hints">
                {t('chat.modelPicker.dialog.total', { count: rows.length })}
              </span>
            ) : null}
          </footer>
        </div>
      </DialogContent>
      </Dialog>
    </>
  )
}
