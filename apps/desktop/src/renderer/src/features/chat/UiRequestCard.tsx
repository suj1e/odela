import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleHelp, Clock3, ShieldCheck, X } from 'lucide-react'
import type { WorkspaceUiAnswer, WorkspaceUiRequest } from '@shared/protocol'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

function secondsLeft(request: WorkspaceUiRequest, now: number): number | null {
  if (!request.timeoutMs || request.timeoutMs <= 0) return null
  const deadline = Date.parse(request.createdAt) + request.timeoutMs
  if (!Number.isFinite(deadline)) return null
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}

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
  const [value, setValue] = useState(request.method === 'editor' ? request.defaultValue ?? '' : '')
  const [selected, setSelected] = useState<string | null>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const remaining = secondsLeft(request, now)
  const expired = remaining === 0
  const isConfirm = request.method === 'confirm'
  const isEditor = request.method === 'editor'
  const canSubmit =
    !expired &&
    (isConfirm ||
      (request.method === 'select' ? selected !== null : true))

  useEffect(() => {
    setValue(request.method === 'editor' ? request.defaultValue ?? '' : '')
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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
        return
      }
      if (event.key !== 'Enter' || isConfirm || expired) return
      if (isEditor && !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      if (!canSubmit) return
      onAnswer(request.method === 'select' ? { value: selected ?? '' } : { value })
    }
    const element = cardRef.current
    if (!element) return
    element.addEventListener('keydown', onKeyDown)
    return () => element.removeEventListener('keydown', onKeyDown)
  }, [canSubmit, expired, isConfirm, isEditor, onAnswer, onCancel, request.method, selected, value])

  const options = request.options ?? []
  const Icon = isConfirm ? ShieldCheck : CircleHelp
  const timeoutLabel = useMemo(() => {
    if (remaining === null) return null
    return remaining > 0
      ? t('chat.uiRequest.expiresIn', { seconds: remaining })
      : t('chat.uiRequest.expired')
  }, [remaining, t])

  const submit = (): void => {
    if (!canSubmit) return
    onAnswer(request.method === 'select' ? { value: selected ?? '' } : { value })
  }

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="group"
      aria-labelledby={`ui-request-${request.id}`}
      className="my-2 rounded-xl border border-input bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <h3 id={`ui-request-${request.id}`} className="text-[13px] font-semibold leading-5">
              {request.title}
            </h3>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {total > 1 ? (
                <span className="text-[10px] tabular-nums text-muted-foreground">
                  {index + 1} / {total}
                </span>
              ) : null}
              {timeoutLabel ? (
                <span
                  className={cn(
                    'flex items-center gap-1 text-[10px] tabular-nums text-muted-foreground',
                    remaining !== null && remaining <= 5 && remaining > 0 && 'text-destructive',
                    expired && 'text-destructive'
                  )}
                >
                  <Clock3 className="size-3" aria-hidden />
                  {timeoutLabel}
                </span>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('chat.actions.cancel')}
                title={t('chat.actions.cancel')}
                disabled={expired}
                onClick={onCancel}
              >
                <X />
              </Button>
            </div>
          </div>
          {request.message ? (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{request.message}</p>
          ) : null}

          {request.method === 'select' ? (
            <div className="mt-2 flex flex-col gap-1">
              {options.map((option, optionIndex) => (
                <button
                  key={`${option.value}-${optionIndex}`}
                  type="button"
                  disabled={expired}
                  aria-pressed={selected === option.value}
                  className={cn(
                    'flex min-h-8 items-center gap-2 rounded-lg border px-2.5 text-left text-xs transition-colors',
                    selected === option.value
                      ? 'border-primary bg-muted text-foreground'
                      : 'border-border text-muted-foreground hover:border-input hover:text-foreground',
                    expired && 'opacity-50'
                  )}
                  onClick={() => setSelected(option.value)}
                >
                  <span className="font-mono text-[9px] text-muted-foreground">
                    {optionIndex + 1}
                  </span>
                  <span
                    className={cn(
                      'size-3 rounded-full border',
                      selected === option.value ? 'border-primary bg-primary' : 'border-input'
                    )}
                    aria-hidden
                  />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          ) : null}

          {request.method === 'input' ? (
            <Input
              className="mt-2 h-8 text-xs"
              value={value}
              placeholder={request.placeholder}
              disabled={expired}
              autoFocus
              onChange={(event) => setValue(event.target.value)}
            />
          ) : null}

          {isEditor ? (
            <Textarea
              className="mt-2 min-h-28 resize-y font-mono text-xs"
              value={value}
              disabled={expired}
              autoFocus
              onChange={(event) => setValue(event.target.value)}
            />
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2 border-t border-border pt-2.5">
        <span className="text-[10px] text-muted-foreground">
          {expired
            ? t('chat.uiRequest.expiredHint')
            : isConfirm
              ? t('chat.uiRequest.confirmHint')
              : isEditor
                ? t('chat.uiRequest.editorHint')
                : t('chat.uiRequest.inputHint')}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {isConfirm ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={expired}
                onClick={() => onAnswer({ confirmed: false })}
              >
                {t('chat.actions.deny')}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={expired}
                onClick={() => onAnswer({ confirmed: true })}
              >
                {t('chat.actions.allow')}
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" disabled={!canSubmit} onClick={submit}>
              {isEditor ? t('chat.actions.save') : t('chat.actions.submit')}
            </Button>
          )}
        </div>
      </div>
      {expired ? (
        <span className="sr-only" role="status">
          {t('chat.uiRequest.expiredHint')}
        </span>
      ) : null}
    </div>
  )
}
