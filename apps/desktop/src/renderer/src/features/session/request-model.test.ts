import { beforeAll, describe, expect, it } from 'vitest'
import i18n from '../../i18n'
import zhSession from '../../i18n/locales/zh-CN/session.json'
import type { UiFormField, UiQuestion, QuestionDraft } from './request-model'

import {
  CUSTOM_OPTION,
  initialFormValues,
  initialQuestionDrafts,
  toAnswerItems,
  toFormData,
  validateForm,
  validateQuestions
} from './request-model'

beforeAll(async () => {
  if (!i18n.isInitialized) {
    await i18n.init({
      resources: { 'zh-CN': { translation: zhSession } },
      lng: 'zh-CN',
      fallbackLng: 'zh-CN',
      initAsync: false,
      interpolation: { escapeValue: false },
      returnNull: false
    })
  }
})

function textField(overrides: Partial<UiFormField> = {}): UiFormField {
  return { name: 'name', label: 'Name', type: 'text', ...overrides }
}

describe('form values', () => {
  it('uses normalized checked options for selects, radios and checkboxes', () => {
    const fields: UiFormField[] = [
      {
        name: 'service',
        label: 'Service',
        type: 'select',
        options: [
          { value: 'web', label: 'Web', checked: true },
          { value: 'worker', label: 'Worker' }
        ]
      },
      {
        name: 'region',
        label: 'Region',
        type: 'radio',
        options: [
          { value: 'eu', label: 'EU' },
          { value: 'us', label: 'US', checked: true }
        ]
      },
      {
        name: 'features',
        label: 'Features',
        type: 'checkbox',
        options: [
          { value: 'cache', label: 'Cache', checked: true },
          { value: 'cdn', label: 'CDN' }
        ]
      },
      { name: 'token', label: 'Token', type: 'hidden', value: 'secret' }
    ]

    expect(initialFormValues(fields)).toEqual({
      service: 'web',
      region: 'us',
      features: ['cache'],
      token: 'secret'
    })
  })

  it('validates required, length, pattern and type constraints', () => {
    const fields: UiFormField[] = [
      textField({ name: 'title', required: true }),
      textField({ name: 'code', minLength: 3, maxLength: 5 }),
      textField({ name: 'slug', pattern: '[a-z]+' }),
      textField({ name: 'email', inputType: 'email' }),
      textField({ name: 'url', inputType: 'url' }),
      textField({ name: 'age', inputType: 'number', min: 18, max: 120 }),
      textField({ name: 'when', inputType: 'date' })
    ]

    const errors = validateForm(fields, {
      title: ' ',
      code: 'ab',
      slug: 'Bad Slug',
      email: 'nope',
      url: 'not a url',
      age: '17',
      when: '2026-02-31'
    })

    expect(errors).toEqual({
      title: '必填',
      code: '至少 3 个字符',
      slug: '格式不正确',
      email: '请输入有效的邮箱地址',
      url: '请输入有效的网址',
      age: '不小于 18',
      when: '请输入有效日期'
    })
  })

  it('requires at least one checkbox or multi-select option', () => {
    const fields: UiFormField[] = [
      {
        name: 'checks',
        label: 'Checks',
        type: 'checkbox',
        required: true,
        options: [{ value: 'a', label: 'A' }]
      },
      {
        name: 'tags',
        label: 'Tags',
        type: 'select',
        multiple: true,
        required: true,
        options: [{ value: 'one', label: 'One' }]
      }
    ]

    expect(validateForm(fields, { checks: [], tags: [] })).toEqual({
      checks: '必填',
      tags: '必填'
    })
    expect(validateForm(fields, { checks: ['a'], tags: ['one'] })).toEqual({})
  })

  it('serializes arrays for multiple controls and skips disabled fields', () => {
    const fields: UiFormField[] = [
      textField({ name: 'title' }),
      {
        name: 'tags',
        label: 'Tags',
        type: 'select',
        multiple: true,
        options: [{ value: 'one', label: 'One' }]
      },
      {
        name: 'checks',
        label: 'Checks',
        type: 'checkbox',
        options: [{ value: 'a', label: 'A' }]
      },
      textField({ name: 'locked', disabled: true, value: 'x' })
    ]

    expect(
      toFormData(fields, { title: 'hello', tags: ['one'], checks: ['a'], locked: 'x' })
    ).toEqual({ title: 'hello', tags: ['one'], checks: ['a'] })
  })
})

describe('ask questions', () => {
  const questions: UiQuestion[] = [
    {
      id: 'framework',
      question: 'Which framework?',
      header: 'Framework',
      options: [
        { value: 'react', label: 'React' },
        { value: 'vue', label: 'Vue' }
      ],
      recommended: 0
    },
    {
      id: 'features',
      question: 'Which features?',
      options: [
        { value: 'ssr', label: 'SSR' },
        { value: 'ssg', label: 'SSG' }
      ],
      multiple: true
    }
  ]

  it('starts empty so a recommendation is never submitted by accident', () => {
    expect(initialQuestionDrafts(questions)).toEqual({
      framework: { selectedOptions: [], customInput: '' },
      features: { selectedOptions: [], customInput: '' }
    })
  })

  it('requires an answer per question and rejects invented options', () => {
    const drafts: Record<string, QuestionDraft> = {
      framework: { selectedOptions: [], customInput: '' },
      features: { selectedOptions: ['unknown'], customInput: '' }
    }

    expect(validateQuestions(questions, drafts)).toEqual({
      framework: '请选择或填写答案',
      features: '选择无效'
    })
  })

  it('submits selected options plus a custom answer', () => {
    const drafts: Record<string, QuestionDraft> = {
      framework: { selectedOptions: [CUSTOM_OPTION], customInput: ' Svelte ' },
      features: { selectedOptions: ['ssr'], customInput: '' }
    }

    expect(validateQuestions(questions, drafts)).toEqual({})
    expect(toAnswerItems(questions, drafts)).toEqual([
      { id: 'framework', selectedOptions: [], customInput: 'Svelte' },
      { id: 'features', selectedOptions: ['ssr'] }
    ])
  })

  it('only sends custom input when the custom option is selected', () => {
    const drafts: Record<string, QuestionDraft> = {
      framework: { selectedOptions: ['react'], customInput: 'ignored' },
      features: { selectedOptions: ['ssg'], customInput: '' }
    }

    expect(toAnswerItems(questions, drafts)[0]).toEqual({
      id: 'framework',
      selectedOptions: ['react']
    })
  })
})
