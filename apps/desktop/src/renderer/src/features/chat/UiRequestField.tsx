import { useTranslation } from 'react-i18next'
import type { WorkspaceUiRequest } from '@shared/protocol'
import { cn } from 'cn'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export function UiRequestField({
  method,
  valueId,
  value,
  placeholder,
  expired,
  onChange
}: {
  method: WorkspaceUiRequest['method']
  valueId: string
  value: string
  placeholder?: string
  expired: boolean
  onChange: (value: string) => void
}): React.JSX.Element | null {
  const { t } = useTranslation()
  if (method !== 'input' && method !== 'editor') return null

  return (
    <Field className="mt-2.5 gap-1.5">
      <FieldLabel
        htmlFor={valueId}
        className="text-[9px] font-semibold tracking-[0.08em] text-muted-foreground"
      >
        {method === 'editor'
          ? t('chat.uiRequest.label.editor')
          : t('chat.uiRequest.label.answer')}
      </FieldLabel>
      {method === 'input' ? (
        <Input
          id={valueId}
          className={cn('h-9 text-xs focus-visible:border-ring', 'focus-visible:ring-0')}
          value={value}
          placeholder={placeholder}
          disabled={expired}
          autoFocus
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Textarea
          id={valueId}
          className={cn(
            'min-h-28 resize-y font-mono text-xs focus-visible:border-ring',
            'focus-visible:ring-0'
          )}
          value={value}
          disabled={expired}
          autoFocus
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  )
}
