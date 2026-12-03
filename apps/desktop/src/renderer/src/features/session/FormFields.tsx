import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { FormErrors, FormValue, FormValues, UiFormField } from './request-model'
import { cn } from 'cn'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

interface FormFieldsProps {
  fields: UiFormField[]
  values: FormValues
  errors: FormErrors
  disabled?: boolean
  onChange: (name: string, value: FormValue) => void
}

export function FormFields({
  fields,
  values,
  errors,
  disabled,
  onChange
}: FormFieldsProps): React.JSX.Element {
  const { t } = useTranslation()
  const baseId = useId()
  let focusPending = true

  return (
    <FieldGroup className="gap-5">
      {fields.map((field, index) => {
        if (field.type === 'hidden') return null
        const error = errors[field.name]
        const value = values[field.name] ?? ''
        const id = `${baseId}-field-${index}`
        const errorId = `${id}-error`
        const fieldDisabled = disabled || field.disabled
        const autoFocus = focusPending && !fieldDisabled
        if (autoFocus) focusPending = false
        const describedBy = error ? errorId : undefined
        const labelledControl =
          field.type === 'text' ||
          field.type === 'textarea' ||
          (field.type === 'select' && !field.multiple)

        return (
          <Field
            key={field.name}
            data-invalid={Boolean(error)}
            data-disabled={fieldDisabled}
            className="gap-2"
          >
            <FieldLabel htmlFor={labelledControl ? id : undefined} className="text-xs font-medium">
              {field.label || field.name}
              {field.required ? (
                <span aria-hidden className="text-destructive">
                  *
                </span>
              ) : null}
            </FieldLabel>

            {field.type === 'textarea' ? (
              <Textarea
                id={id}
                value={typeof value === 'string' ? value : ''}
                required={field.required}
                disabled={fieldDisabled}
                placeholder={field.placeholder}
                rows={field.rows ?? 4}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                autoFocus={autoFocus}
                className={cn(field.inputType === 'password' && 'font-mono')}
                onChange={(event) => onChange(field.name, event.target.value)}
              />
            ) : field.type === 'select' && !field.multiple ? (
              <>
                <Select
                  value={typeof value === 'string' ? value : ''}
                  disabled={fieldDisabled}
                  onValueChange={(next) => onChange(field.name, next)}
                >
                  <SelectTrigger
                    id={id}
                    aria-invalid={Boolean(error)}
                    aria-describedby={describedBy}
                    autoFocus={autoFocus}
                    className="w-full"
                  >
                    <SelectValue placeholder={field.placeholder ?? t('session.form.selectPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {(field.options ?? []).map((option) => (
                        <SelectItem
                          key={option.value}
                          value={option.value}
                          disabled={option.disabled}
                        >
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </>
            ) : field.type === 'select' ? (
              <div
                role="group"
                aria-labelledby={id}
                aria-invalid={Boolean(error)}
                aria-required={field.required}
                aria-describedby={describedBy}
                className="flex flex-col gap-2"
              >
                <span id={id} className="sr-only">
                  {field.label || field.name}
                </span>
                {(field.options ?? []).map((option, optionIndex) => {
                  const selected = Array.isArray(value) ? value : []
                  const checked = selected.includes(option.value)
                  return (
                    <Field key={option.value} orientation="horizontal" className="gap-2">
                      <Checkbox
                        id={`${id}-option-${optionIndex}`}
                        checked={checked}
                        disabled={fieldDisabled || option.disabled}
                        onCheckedChange={(next) =>
                          onChange(
                            field.name,
                            next === true
                              ? [...selected, option.value]
                              : selected.filter((item) => item !== option.value)
                          )
                        }
                      />
                      <FieldLabel
                        htmlFor={`${id}-option-${optionIndex}`}
                        className="text-xs font-normal"
                      >
                        {option.label}
                      </FieldLabel>
                    </Field>
                  )
                })}
              </div>
            ) : field.type === 'radio' ? (
              <RadioGroup
                value={typeof value === 'string' ? value : ''}
                disabled={fieldDisabled}
                aria-labelledby={id}
                aria-invalid={Boolean(error)}
                aria-required={field.required}
                aria-describedby={describedBy}
                onValueChange={(next) => onChange(field.name, next)}
                className="gap-2"
              >
                <span id={id} className="sr-only">
                  {field.label || field.name}
                </span>
                {(field.options ?? []).map((option, optionIndex) => (
                  <Field key={option.value} orientation="horizontal" className="gap-2">
                    <RadioGroupItem
                      id={`${id}-option-${optionIndex}`}
                      value={option.value}
                      disabled={fieldDisabled || option.disabled}
                    />
                    <FieldLabel
                      htmlFor={`${id}-option-${optionIndex}`}
                      className="text-xs font-normal"
                    >
                      {option.label}
                    </FieldLabel>
                  </Field>
                ))}
              </RadioGroup>
            ) : field.type === 'checkbox' ? (
              <div
                role="group"
                aria-labelledby={id}
                aria-invalid={Boolean(error)}
                aria-required={field.required}
                aria-describedby={describedBy}
                className="flex flex-col gap-2"
              >
                <span id={id} className="sr-only">
                  {field.label || field.name}
                </span>
                {(field.options ?? []).map((option, optionIndex) => {
                  const selected = Array.isArray(value) ? value : []
                  const checked = selected.includes(option.value)
                  return (
                    <Field key={option.value} orientation="horizontal" className="gap-2">
                      <Checkbox
                        id={`${id}-option-${optionIndex}`}
                        checked={checked}
                        disabled={fieldDisabled || option.disabled}
                        onCheckedChange={(next) =>
                          onChange(
                            field.name,
                            next === true
                              ? [...selected, option.value]
                              : selected.filter((item) => item !== option.value)
                          )
                        }
                      />
                      <FieldContent>
                        <FieldLabel
                          htmlFor={`${id}-option-${optionIndex}`}
                          className="text-xs font-normal"
                        >
                          {option.label}
                        </FieldLabel>
                      </FieldContent>
                    </Field>
                  )
                })}
              </div>
            ) : (
              <Input
                id={id}
                value={typeof value === 'string' ? value : ''}
                type={field.inputType ?? 'text'}
                required={field.required}
                disabled={fieldDisabled}
                placeholder={field.placeholder}
                min={field.min}
                max={field.max}
                minLength={field.minLength}
                maxLength={field.maxLength}
                pattern={field.pattern}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                autoFocus={autoFocus}
                onChange={(event) => onChange(field.name, event.target.value)}
              />
            )}

            {error ? <FieldError id={errorId}>{error}</FieldError> : null}
          </Field>
        )
      })}
    </FieldGroup>
  )
}
