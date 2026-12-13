import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceUiAnswer, WorkspaceUiRequest } from '@shared/protocol'
import { cn } from 'cn'
import { Progress } from '@/components/ui/progress'
import { UiRequestField } from './UiRequestField'
import { UiRequestFooter } from './UiRequestFooter'
import { UiRequestHeader } from './UiRequestHeader'
import { UiRequestOptions } from './UiRequestOptions'
import { secondsLeft, timeoutProgress } from './ui-request'

const EMPTY_OPTIONS: NonNullable<WorkspaceUiRequest['options']> = []

export function UiRequestCard({
  request,
  total,
  index,
  onAnswer,
  onCancel
}: {
  request: WorkspaceUiRequest
  total: number
  index: number
  onAnswer: (value: WorkspaceUiAnswer) => void
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Date.now())
  const [value, setValue] = useState(
    request.method === 'editor' || request.method === 'input' ? request.defaultValue ?? '' : ''
  )
  const [selected, setSelected] = useState<string | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  const remaining = secondsLeft(request, now)
  const progress = timeoutProgress(request, now)
  const expired = remaining === 0
  const warning = remaining !== null && remaining > 0 && remaining <= 5
  const isConfirm = request.method === 'confirm'
  const isEditor = request.method === 'editor'
  const isSelect = request.method === 'select'
  const options = request.options ?? EMPTY_OPTIONS
  const canSubmit = !expired && (isConfirm || (isSelect ? selected !== null : true))
  const titleId = `ui-request-${request.id}`
  const messageId = `${titleId}-message`
  const valueId = `${titleId}-value`

  useEffect(() => {
    setValue(
      request.method === 'editor' || request.method === 'input' ? request.defaultValue ?? '' : ''
    )
    setSelected(null)
    setNow(Date.now())
    if (request.method === 'input' || request.method === 'editor') return
    cardRef.current?.focus({ preventScroll: true })
  }, [request.id, request.method, request.defaultValue])

  useEffect(() => {
    if (request.timeoutMs == null || request.timeoutMs <= 0) return
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [request.id, request.timeoutMs])

  const submit = useCallback((): void => {
    if (!canSubmit) return
    onAnswer(isSelect ? { value: selected ?? '' } : { value })
  }, [canSubmit, isSelect, onAnswer, selected, value])

  useEffect(() => {
    const element = cardRef.current
    if (!element) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
        return
      }
      if (expired) return
      const target = event.target instanceof HTMLElement ? event.target : null

      if (isSelect && options.length > 0 && target === element) {
        if (/^[1-9]$/.test(event.key)) {
          const option = options[Number(event.key) - 1]
          if (option) {
            event.preventDefault()
            setSelected(option.value)
          }
          return
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const currentIndex = options.findIndex((option) => option.value === selected)
          const delta = event.key === 'ArrowDown' ? 1 : -1
          const nextIndex =
            currentIndex < 0
              ? delta > 0
                ? 0
                : options.length - 1
              : (currentIndex + delta + options.length) % options.length
          setSelected(options[nextIndex]?.value ?? null)
          return
        }
      }

      if (target?.closest('button')) return
      if (event.key !== 'Enter' || isConfirm) return
      if (isEditor && !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      submit()
    }
    element.addEventListener('keydown', onKeyDown)
    return () => element.removeEventListener('keydown', onKeyDown)
  }, [expired, isConfirm, isEditor, isSelect, onCancel, options, selected, submit])

  const timerLabel =
    remaining === null
      ? null
      : remaining > 0
        ? t('chat.uiRequest.timer', { seconds: remaining })
        : t('chat.uiRequest.expired')
  const timerLabelFull =
    remaining === null
      ? null
      : remaining > 0
        ? t('chat.uiRequest.expiresIn', { seconds: remaining })
        : t('chat.uiRequest.expiredHint')
  const hint = expired
    ? t('chat.uiRequest.expiredHint')
    : isConfirm
      ? t('chat.uiRequest.confirmHint')
      : isSelect
        ? selected === null
          ? t('chat.uiRequest.selectOption')
          : t('chat.uiRequest.selectHint')
        : isEditor
          ? t('chat.uiRequest.editorHint')
          : t('chat.uiRequest.inputHint')
  const primaryLabel = isSelect
    ? t('chat.uiRequest.continue')
    : isEditor
      ? t('chat.actions.save')
      : t('chat.actions.submit')

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="group"
      aria-labelledby={titleId}
      {...(request.message ? { 'aria-describedby': messageId } : {})}
      className={cn(
        'relative my-2 w-full max-w-[640px] overflow-hidden rounded-xl border border-border/80 surface-control outline-none',
        'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-150'
      )}
    >
      <UiRequestHeader
        request={request}
        titleId={titleId}
        total={total}
        index={index}
        timerLabel={timerLabel}
        timerLabelFull={timerLabelFull}
        warning={warning}
        expired={expired}
        onCancel={onCancel}
      />

      <div className="px-3.5 pt-2">
        {request.message ? (
          <p id={messageId} className="text-[11.5px] leading-5 text-muted-foreground">
            {request.message}
          </p>
        ) : null}

        {isSelect ? (
          <UiRequestOptions
            titleId={titleId}
            options={options}
            selected={selected}
            expired={expired}
            onSelect={setSelected}
          />
        ) : null}

        <UiRequestField
          method={request.method}
          valueId={valueId}
          value={value}
          placeholder={request.placeholder}
          expired={expired}
          onChange={setValue}
        />
      </div>

      <UiRequestFooter
        isConfirm={isConfirm}
        expired={expired}
        canSubmit={canSubmit}
        hint={hint}
        primaryLabel={primaryLabel}
        onAnswer={onAnswer}
        onPrimary={submit}
        onCancel={onCancel}
      />

      {progress !== null ? (
        <Progress
          aria-hidden
          value={progress}
          className={cn(
            'absolute inset-x-0 bottom-0 h-0.5 rounded-none bg-border/40',
            warning || expired
              ? '[&>[data-slot=progress-indicator]]:bg-destructive'
              : '[&>[data-slot=progress-indicator]]:bg-[var(--brand-1)]'
          )}
        />
      ) : null}

      {expired ? (
        <span className="sr-only" role="status">
          {t('chat.uiRequest.expiredHint')}
        </span>
      ) : null}
    </div>
  )
}
