import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, ShieldCheck } from 'lucide-react'
import type { WorkspaceUiAnswer, WorkspaceUiRequest } from '@shared/protocol'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Textarea } from '@/components/ui/textarea'
import { AskQuestions } from '@/features/session/AskQuestions'
import { FormFields } from '@/features/session/FormFields'
import type { FormValues, UiQuestion } from '@/features/session/request-model'
import {
  initialFormValues,
  toFormData,
  validateForm
} from '@/features/session/request-model'

export function UiRequestDialog({
  request,
  onAnswer,
  onCancel
}: {
  request: WorkspaceUiRequest
  onAnswer: (value: WorkspaceUiAnswer) => void
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const fields = request.fields ?? []
  const questions = request.questions ?? []
  const [attempted, setAttempted] = useState(false)
  const [value, setValue] = useState(request.defaultValue ?? '')
  const [formValues, setFormValues] = useState<FormValues>(() => initialFormValues(fields))
  const formErrors = validateForm(fields, formValues)
  const inputError = request.required && !value.trim() ? t('chat.uiRequest.required') : null
  const dismiss = (next: boolean): void => {
    if (!next) onCancel()
  }

  useEffect(() => {
    setAttempted(false)
    setValue(request.defaultValue ?? '')
    setFormValues(initialFormValues(request.fields ?? []))
  }, [request.id])

  const legacyQuestions: UiQuestion[] = request.options?.length
    ? [
        {
          id: request.id,
          question: request.message ?? t('chat.uiRequest.selectOption'),
          options: request.options,
          multiple: request.multiple
        }
      ]
    : []

  if (request.method === 'confirm') {
    return (
      <Dialog open>
        <DialogContent className="sm:max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{request.title}</DialogTitle>
            <DialogDescription className="sr-only">
              {request.message ?? t('chat.uiRequest.confirmDescription')}
            </DialogDescription>
          </DialogHeader>
          <Alert>
            <ShieldCheck />
            <AlertTitle>{t('chat.uiRequest.confirmTitle')}</AlertTitle>
            <AlertDescription>{request.message ?? request.title}</AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" onClick={() => onAnswer({ confirmed: false })}>
              {t('chat.actions.deny')}
            </Button>
            <Button onClick={() => onAnswer({ confirmed: true })}>
              {t('chat.actions.allow')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  if (request.method === 'ask' && questions.length > 0) {
    return (
      <Dialog open onOpenChange={dismiss}>
        <DialogContent className="max-h-[min(720px,90vh)] gap-3 sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{request.title}</DialogTitle>
            <DialogDescription className="sr-only">
              {request.message ?? t('chat.uiRequest.answerDescription')}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[min(58vh,540px)] pr-2">
            <AskQuestions
              key={request.id}
              questions={questions}
              onAnswer={(answers) => onAnswer({ answers })}
              onCancel={onCancel}
            />
          </ScrollArea>
        </DialogContent>
      </Dialog>
    )
  }

  if ((request.method === 'ask' || request.method === 'select') && legacyQuestions.length > 0) {
    return (
      <Dialog open onOpenChange={dismiss}>
        <DialogContent className="max-h-[min(720px,90vh)] gap-3 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{request.title}</DialogTitle>
            <DialogDescription className="sr-only">
              {request.message ?? t('chat.uiRequest.selectDescription')}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[min(58vh,540px)] pr-2">
            <AskQuestions
              key={request.id}
              questions={legacyQuestions}
              allowCustom={request.method === 'ask'}
              onCancel={onCancel}
              onAnswer={(answers) => {
                if (request.multiple) {
                  onAnswer({ answers })
                  return
                }
                const answer = answers[0]
                onAnswer({ value: answer?.customInput ?? answer?.selectedOptions[0] ?? '' })
              }}
            />
          </ScrollArea>
        </DialogContent>
      </Dialog>
    )
  }

  if (request.method === 'form') {
    return (
      <Dialog open onOpenChange={dismiss}>
        <DialogContent className="max-h-[min(760px,90vh)] gap-3 sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{request.title}</DialogTitle>
            <DialogDescription className="sr-only">
              {request.message ?? t('chat.uiRequest.formDescription')}
            </DialogDescription>
          </DialogHeader>
          <form
            noValidate
            className="flex min-h-0 flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              setAttempted(true)
              if (Object.keys(validateForm(fields, formValues)).length > 0) return
              onAnswer({ data: toFormData(fields, formValues) })
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                event.currentTarget.requestSubmit()
              }
            }}
          >
            {request.message ? (
              <p className="text-sm text-muted-foreground">{request.message}</p>
            ) : null}
            {attempted && Object.keys(formErrors).length > 0 ? (
              <Alert variant="destructive">
                <AlertTitle>{t('chat.uiRequest.invalidTitle')}</AlertTitle>
                <AlertDescription>{t('chat.uiRequest.invalidDescription')}</AlertDescription>
              </Alert>
            ) : null}
            <ScrollArea className="max-h-[min(52vh,480px)] pr-2">
              <FormFields
                fields={fields}
                values={formValues}
                errors={attempted ? formErrors : {}}
                onChange={(name, next) =>
                  setFormValues((current) => ({ ...current, [name]: next }))
                }
              />
            </ScrollArea>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onCancel}>
                {t('chat.actions.cancel')}
              </Button>
              <Button type="submit">{t('chat.actions.submit')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    )
  }

  if (request.method === 'open_url' && request.url) {
    return (
      <Dialog open onOpenChange={dismiss}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{request.title}</DialogTitle>
            <DialogDescription>
              {request.message ?? t('chat.uiRequest.openUrlDescription')}
            </DialogDescription>
          </DialogHeader>
          <Alert>
            <ExternalLink />
            <AlertTitle>{t('chat.uiRequest.externalLink')}</AlertTitle>
            <AlertDescription className="break-all">{request.url}</AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" onClick={onCancel}>
              {t('chat.actions.cancel')}
            </Button>
            <Button asChild>
              <a href={request.url} target="_blank" rel="noreferrer">
                {t('chat.uiRequest.openLink')}
                <ExternalLink data-icon="inline-end" />
              </a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  const isEditor = request.method === 'editor'

  return (
    <Dialog open onOpenChange={dismiss}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{request.title}</DialogTitle>
          <DialogDescription>
            {request.message ??
              (isEditor
                ? t('chat.uiRequest.editDescription')
                : t('chat.uiRequest.inputDescription'))}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            setAttempted(true)
            if (inputError) return
            onAnswer({ value })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              event.currentTarget.requestSubmit()
            }
          }}
        >
          <FieldGroup>
            <Field data-invalid={attempted && Boolean(inputError)}>
              <FieldLabel htmlFor="ui-request-input" className="text-xs font-medium">
                {isEditor
                  ? t('chat.uiRequest.label.editor')
                  : request.secret
                    ? t('chat.uiRequest.label.secret')
                    : t('chat.uiRequest.label.answer')}
                {request.required ? (
                  <span aria-hidden className="text-destructive">
                    *
                  </span>
                ) : null}
              </FieldLabel>
              {isEditor ? (
                <Textarea
                  id="ui-request-input"
                  value={value}
                  rows={10}
                  autoFocus
                  spellCheck={false}
                  className="min-h-40 font-mono text-xs"
                  aria-invalid={attempted && Boolean(inputError)}
                  aria-describedby={attempted && inputError ? 'ui-request-error' : undefined}
                  onChange={(event) => setValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault()
                      event.currentTarget.form?.requestSubmit()
                    }
                  }}
                />
              ) : (
                <Input
                  id="ui-request-input"
                  value={value}
                  type={request.secret ? 'password' : 'text'}
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  aria-invalid={attempted && Boolean(inputError)}
                  aria-describedby={attempted && inputError ? 'ui-request-error' : undefined}
                  onChange={(event) => setValue(event.target.value)}
                />
              )}
              {attempted && inputError ? (
                <FieldError id="ui-request-error">{inputError}</FieldError>
              ) : null}
            </Field>
          </FieldGroup>
          <DialogFooter className="items-center">
            {isEditor ? (
              <span className="mr-auto flex items-center gap-1 text-[11px] text-muted-foreground">
                <Kbd>⌘</Kbd>
                <Kbd>↵</Kbd>
                {t('chat.uiRequest.submitShortcut')}
              </span>
            ) : null}
            <Button type="button" variant="outline" onClick={onCancel}>
              {t('chat.actions.cancel')}
            </Button>
            <Button type="submit">{t('chat.actions.submit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
