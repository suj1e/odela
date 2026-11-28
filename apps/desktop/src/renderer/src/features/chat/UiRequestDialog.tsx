import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { WorkspaceUiAnswer, WorkspaceUiRequest } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'
import { Textarea } from '@/components/ui/textarea'

export function UiRequestDialog({
  request,
  onAnswer,
  onCancel
}: {
  request: WorkspaceUiRequest
  onAnswer: (value: WorkspaceUiAnswer) => void
  onCancel: () => void
}): React.JSX.Element {
  const [value, setValue] = useState(request.defaultValue ?? '')
  const [formValues, setFormValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (request.fields ?? []).map((field) => [
        field.name,
        field.value ?? (field.type === 'checkbox' && field.value === 'true' ? 'true' : '')
      ])
    )
  )

  const fields = request.fields ?? []
  const complete = fields.every(
    (field) => !field.required || field.type === 'checkbox' || formValues[field.name]
  )

  return (
    <Dialog open>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{request.title}</DialogTitle>
          {request.message ? <DialogDescription>{request.message}</DialogDescription> : null}
        </DialogHeader>

        {request.method === 'confirm' ? (
          <>
            <Item variant="outline">
              <ItemMedia variant="icon">
                <ShieldCheck />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{request.title}</ItemTitle>
                <ItemDescription>{request.message ?? '允许继续执行这个操作。'}</ItemDescription>
              </ItemContent>
            </Item>
            <DialogFooter>
            <Button variant="outline" onClick={() => onAnswer({ confirmed: false })}>
              拒绝
            </Button>
            <Button onClick={() => onAnswer({ confirmed: true })}>允许</Button>
            </DialogFooter>
          </>
        ) : request.method === 'select' || request.method === 'ask' ? (
          <div className="grid gap-1.5">
            {request.options?.map((option) => (
              <Button
                key={option.value}
                variant="outline"
                className="h-auto justify-start px-3 py-2 text-left"
                onClick={() => onAnswer({ value: option.value })}
              >
                <span className="grid gap-0.5">
                  <span>{option.label}</span>
                  {option.description ? (
                    <span className="text-xs font-normal text-muted-foreground">
                      {option.description}
                    </span>
                  ) : null}
                </span>
              </Button>
            ))}
            <Button variant="ghost" onClick={onCancel}>
              取消
            </Button>
          </div>
        ) : request.method === 'input' ? (
          <div className="grid gap-2">
            <Input
              value={value}
              type={request.secret ? 'password' : 'text'}
              onChange={(event) => setValue(event.target.value)}
              autoFocus
            />
            <DialogFooter>
              <Button variant="outline" onClick={onCancel}>
                取消
              </Button>
              <Button onClick={() => onAnswer({ value })}>提交</Button>
            </DialogFooter>
          </div>
        ) : request.method === 'editor' ? (
          <div className="grid gap-2">
            <Textarea
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="min-h-40 font-mono text-xs"
              autoFocus
            />
            <DialogFooter>
              <Button variant="outline" onClick={onCancel}>
                取消
              </Button>
              <Button onClick={() => onAnswer({ value })}>提交</Button>
            </DialogFooter>
          </div>
        ) : request.method === 'form' ? (
          <div className="grid gap-3">
            {fields.map((field) => {
              if (field.type === 'hidden') return null
              const current = formValues[field.name] ?? ''
              const update = (next: string): void =>
                setFormValues((values) => ({ ...values, [field.name]: next }))

              return (
                <label key={field.name} className="grid gap-1.5 text-xs">
                  <span className="font-medium">
                    {field.label}
                    {field.required ? <span className="text-destructive"> *</span> : null}
                  </span>
                  {field.type === 'textarea' ? (
                    <Textarea
                      value={current}
                      placeholder={field.placeholder}
                      onChange={(event) => update(event.target.value)}
                    />
                  ) : field.type === 'select' || field.type === 'radio' ? (
                    <select
                      value={current}
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      onChange={(event) => update(event.target.value)}
                    >
                      <option value="">Select…</option>
                      {field.options?.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'checkbox' ? (
                    <input
                      type="checkbox"
                      checked={current === 'true'}
                      onChange={(event) => update(event.target.checked ? 'true' : 'false')}
                    />
                  ) : (
                    <Input
                      value={current}
                      type={field.inputType ?? 'text'}
                      placeholder={field.placeholder}
                      onChange={(event) => update(event.target.value)}
                    />
                  )}
                </label>
              )
            })}
            <DialogFooter>
              <Button variant="outline" onClick={onCancel}>
                取消
              </Button>
              <Button disabled={!complete} onClick={() => onAnswer({ data: formValues })}>
                提交
              </Button>
            </DialogFooter>
          </div>
        ) : request.method === 'open_url' && request.url ? (
          <div className="grid gap-2">
            <a
              href={request.url}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-primary underline underline-offset-4"
            >
              打开链接
            </a>
            <DialogFooter>
              <Button variant="outline" onClick={onCancel}>
                取消
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <DialogFooter>
            <Button variant="outline" onClick={onCancel}>
              取消
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
