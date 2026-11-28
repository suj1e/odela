import { useEffect, useState } from 'react'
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
  const fields = request.fields ?? []
  const questions = request.questions ?? []
  const [attempted, setAttempted] = useState(false)
  const [value, setValue] = useState(request.defaultValue ?? '')
  const [formValues, setFormValues] = useState<FormValues>(() => initialFormValues(fields))
  const formErrors = validateForm(fields, formValues)
  const inputError = request.required && !value.trim() ? '必填' : null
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
          question: request.message ?? '请选择一个选项',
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
              {request.message ?? '确认是否继续这个操作。'}
            </DialogDescription>
          </DialogHeader>
          <Alert>
            <ShieldCheck />
            <AlertTitle>需要确认</AlertTitle>
            <AlertDescription>{request.message ?? request.title}</AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" onClick={() => onAnswer({ confirmed: false })}>
              拒绝
            </Button>
            <Button onClick={() => onAnswer({ confirmed: true })}>允许</Button>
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
              {request.message ?? '回答问题后继续。'}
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
              {request.message ?? '请选择一个选项。'}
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
              {request.message ?? '填写表单后提交。'}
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
                <AlertTitle>无法提交</AlertTitle>
                <AlertDescription>请修正标出的字段后重试。</AlertDescription>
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
                取消
              </Button>
              <Button type="submit">提交</Button>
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
              {request.message ?? '这个请求需要打开外部链接。'}
            </DialogDescription>
          </DialogHeader>
          <Alert>
            <ExternalLink />
            <AlertTitle>外部链接</AlertTitle>
            <AlertDescription className="break-all">{request.url}</AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" onClick={onCancel}>
              取消
            </Button>
            <Button asChild>
              <a href={request.url} target="_blank" rel="noreferrer">
                打开链接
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
            {request.message ?? (isEditor ? '编辑内容后提交。' : '输入内容后提交。')}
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
                {isEditor ? '内容' : request.secret ? '密钥' : '回答'}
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
                提交
              </span>
            ) : null}
            <Button type="button" variant="outline" onClick={onCancel}>
              取消
            </Button>
            <Button type="submit">提交</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
