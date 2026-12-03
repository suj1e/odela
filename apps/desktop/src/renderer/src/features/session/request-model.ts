import type { WorkspaceUiAnswer, WorkspaceUiRequest } from '@shared/protocol'
import i18n from '../../i18n'

export type UiFormField = NonNullable<WorkspaceUiRequest['fields']>[number]
export type UiQuestion = NonNullable<WorkspaceUiRequest['questions']>[number]

export type UiAnswerItem = Extract<WorkspaceUiAnswer, { answers: unknown }>['answers'][number]

export type FormValue = string | string[]
export type FormValues = Record<string, FormValue>
export type FormErrors = Record<string, string>

export const CUSTOM_OPTION = '__odela_custom__'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const TIME = /^\d{2}:\d{2}(?::\d{2})?$/

/** Initial state mirrors the normalized defaults core parsed from the HTML form. */
export function initialFormValues(fields: UiFormField[]): FormValues {
  const values: FormValues = {}
  for (const field of fields) {
    if (field.type === 'checkbox' || (field.type === 'select' && field.multiple)) {
      values[field.name] = (field.options ?? [])
        .filter((option) => option.checked)
        .map((option) => option.value)
      continue
    }
    if (field.type === 'radio') {
      const checked = (field.options ?? []).find((option) => option.checked)
      values[field.name] = field.value ?? checked?.value ?? ''
      continue
    }
    if (field.type === 'select') {
      const checked = (field.options ?? []).find((option) => option.checked)
      values[field.name] = checked?.value ?? field.value ?? ''
      continue
    }
    values[field.name] = field.value ?? ''
  }
  return values
}

function textError(field: UiFormField, raw: string): string | null {
  const value = raw.trim()
  if (!value) return field.required ? i18n.t('session.validation.required') : null
  const length = [...value].length
  if (field.minLength !== undefined && length < field.minLength) {
    return i18n.t('session.validation.minLength', { count: field.minLength })
  }
  if (field.maxLength !== undefined && length > field.maxLength) {
    return i18n.t('session.validation.maxLength', { count: field.maxLength })
  }
  switch (field.inputType) {
    case 'email':
      if (!EMAIL.test(value)) return i18n.t('session.validation.email')
      break
    case 'url':
      try {
        const url = new URL(value)
        if (!url.hostname) return i18n.t('session.validation.url')
      } catch {
        return i18n.t('session.validation.url')
      }
      break
    case 'date': {
      const date = new Date(`${value}T00:00:00Z`)
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
      ) {
        return i18n.t('session.validation.date')
      }
      break
    }
    case 'time':
      if (!TIME.test(value)) return i18n.t('session.validation.time')
      break
    case 'datetime-local':
      if (Number.isNaN(Date.parse(value))) return i18n.t('session.validation.time')
      break
    default:
      break
  }
  if (field.min !== undefined || field.max !== undefined) {
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return i18n.t('session.validation.number')
    if (field.min !== undefined && numeric < field.min)
      return i18n.t('session.validation.min', { value: field.min })
    if (field.max !== undefined && numeric > field.max)
      return i18n.t('session.validation.max', { value: field.max })
  }
  if (field.pattern) {
    try {
      if (!new RegExp(`^(?:${field.pattern})$`).test(value))
        return i18n.t('session.validation.pattern')
    } catch {
      // An invalid harness pattern must not make the form impossible to submit.
    }
  }
  return null
}

function choiceError(field: UiFormField, value: FormValue, multiple: boolean): string | null {
  const selected = multiple
    ? Array.isArray(value)
      ? value
      : []
    : Array.isArray(value)
      ? value.slice(0, 1)
      : [value].filter(Boolean)
  if (selected.length === 0) return field.required ? i18n.t('session.validation.required') : null
  const allowed = new Set((field.options ?? []).filter((option) => !option.disabled).map((option) => option.value))
  if (selected.some((option) => !allowed.has(option)))
    return i18n.t('session.validation.invalidSelection')
  return null
}

export function validateForm(fields: UiFormField[], values: FormValues): FormErrors {
  const errors: FormErrors = {}
  for (const field of fields) {
    if (field.type === 'hidden' || field.disabled) continue
    const value = values[field.name] ?? ''
    let error: string | null = null
    if (field.type === 'text' || field.type === 'textarea') {
      error = textError(field, Array.isArray(value) ? value.join(', ') : value)
    } else if (field.type === 'select') {
      error = choiceError(field, value, Boolean(field.multiple))
    } else if (field.type === 'radio') {
      error = choiceError(field, value, false)
    } else if (field.type === 'checkbox') {
      error = choiceError(field, value, true)
    }
    if (error) errors[field.name] = error
  }
  return errors
}

/** Serializes only controls a native form would submit. */
export function toFormData(fields: UiFormField[], values: FormValues): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  for (const field of fields) {
    if (field.disabled) continue
    const value = values[field.name]
    if (field.type === 'checkbox' || (field.type === 'select' && field.multiple)) {
      data[field.name] = Array.isArray(value) ? value.filter(Boolean) : []
      continue
    }
    data[field.name] = Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
  }
  return data
}

export interface QuestionDraft {
  selectedOptions: string[]
  customInput: string
}

export function initialQuestionDrafts(
  questions: UiQuestion[]
): Record<string, QuestionDraft> {
  const drafts: Record<string, QuestionDraft> = {}
  for (const question of questions) {
    drafts[question.id] = { selectedOptions: [], customInput: '' }
  }
  return drafts
}

export function validateQuestions(
  questions: UiQuestion[],
  drafts: Record<string, QuestionDraft>
): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const question of questions) {
    const draft = drafts[question.id] ?? { selectedOptions: [], customInput: '' }
    const selected = draft.selectedOptions.filter((value) => value !== CUSTOM_OPTION)
    const custom = draft.selectedOptions.includes(CUSTOM_OPTION)
      ? draft.customInput.trim()
      : ''
    if (selected.length === 0 && !custom) {
      errors[question.id] = i18n.t('session.validation.chooseOption')
      continue
    }
    if (!question.multiple && selected.length > 1) {
      errors[question.id] = i18n.t('session.validation.singleOption')
      continue
    }
    const allowed = new Set(question.options.map((option) => option.value))
    if (selected.some((value) => !allowed.has(value))) {
      errors[question.id] = i18n.t('session.validation.invalidSelection')
    }
  }
  return errors
}

export function toAnswerItems(
  questions: UiQuestion[],
  drafts: Record<string, QuestionDraft>
): UiAnswerItem[] {
  return questions.map((question) => {
    const draft = drafts[question.id] ?? { selectedOptions: [], customInput: '' }
    const customSelected = draft.selectedOptions.includes(CUSTOM_OPTION)
    const custom = customSelected ? draft.customInput.trim() : ''
    const item: UiAnswerItem = {
      id: question.id,
      selectedOptions: draft.selectedOptions.filter((value) => value !== CUSTOM_OPTION)
    }
    if (custom) item.customInput = custom
    return item
  })
}
