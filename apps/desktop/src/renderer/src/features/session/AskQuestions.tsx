import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import type { UiAnswerItem, UiQuestion } from './request-model'
import {
  CUSTOM_OPTION,
  initialQuestionDrafts,
  toAnswerItems,
  validateQuestions,
  type QuestionDraft
} from './request-model'

interface AskQuestionsProps {
  questions: UiQuestion[]
  allowCustom?: boolean
  onAnswer: (answers: UiAnswerItem[]) => void
  onCancel: () => void
}

export function AskQuestions({
  questions,
  allowCustom = true,
  onAnswer,
  onCancel
}: AskQuestionsProps): React.JSX.Element {
  const { t } = useTranslation()
  const [drafts, setDrafts] = useState(() => initialQuestionDrafts(questions))
  const [attempted, setAttempted] = useState(false)
  const errors = attempted ? validateQuestions(questions, drafts) : {}
  const hasErrors = Object.keys(errors).length > 0

  function update(question: UiQuestion, draft: QuestionDraft): void {
    setDrafts({ ...drafts, [question.id]: draft })
  }

  return (
    <form
      className="flex min-h-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        setAttempted(true)
        if (Object.keys(validateQuestions(questions, drafts)).length > 0) return
        onAnswer(toAnswerItems(questions, drafts))
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          event.currentTarget.requestSubmit()
        }
      }}
    >
      <FieldGroup className="gap-5">
        {questions.map((question) => {
          const draft = drafts[question.id] ?? { selectedOptions: [], customInput: '' }
          const selected = draft.selectedOptions.filter((value) => value !== CUSTOM_OPTION)
          const errorId = `question-${question.id}-error`

          return (
            <FieldSet
              key={question.id}
              data-invalid={Boolean(errors[question.id])}
              className="gap-3"
            >
              <FieldLegend variant="label" className="mb-0">
                {question.header || question.question}
              </FieldLegend>
              {question.header ? (
                <FieldDescription>{question.question}</FieldDescription>
              ) : null}

              {question.multiple ? (
                <div role="group" aria-required className="flex flex-col gap-2">
                  {question.options.map((option, optionIndex) => (
                    <Field
                      key={option.value}
                      orientation="horizontal"
                      className="gap-2 rounded-lg border border-border/70 p-2.5 has-[[data-state=checked]]:border-primary/40 has-[[data-state=checked]]:bg-muted/50"
                    >
                      <Checkbox
                        id={`question-${question.id}-${optionIndex}`}
                        checked={selected.includes(option.value)}
                        onCheckedChange={(next) => {
                          update(question, {
                            ...draft,
                            selectedOptions:
                              next === true
                                ? [
                                    ...draft.selectedOptions.filter(
                                      (value) => value !== option.value
                                    ),
                                    option.value
                                  ]
                                : draft.selectedOptions.filter(
                                    (value) => value !== option.value
                                  )
                          })
                        }}
                      />
                      <FieldContent>
                        <FieldLabel
                          htmlFor={`question-${question.id}-${optionIndex}`}
                          className="text-xs font-normal"
                        >
                          {option.label}
                          {question.recommended === optionIndex ? (
                            <Badge variant="secondary" className="ml-1.5 text-[10px]">
                              {t('session.ask.recommended')}
                            </Badge>
                          ) : null}
                        </FieldLabel>
                        {option.description ? (
                          <FieldDescription className="text-xs">{option.description}</FieldDescription>
                        ) : null}
                      </FieldContent>
                    </Field>
                  ))}
                  {allowCustom ? (
                    <Field
                      orientation="horizontal"
                      className="gap-2 rounded-lg border border-border/70 p-2.5"
                    >
                      <Checkbox
                        id={`question-${question.id}-custom`}
                        checked={draft.selectedOptions.includes(CUSTOM_OPTION)}
                        onCheckedChange={(next) => {
                          update(question, {
                            ...draft,
                            selectedOptions:
                              next === true
                                ? [...draft.selectedOptions, CUSTOM_OPTION]
                                : draft.selectedOptions.filter(
                                    (value) => value !== CUSTOM_OPTION
                                  )
                          })
                        }}
                      />
                      <FieldContent>
                        <FieldLabel
                          htmlFor={`question-${question.id}-custom`}
                          className="text-xs font-normal"
                        >
                          {t('session.ask.other')}
                        </FieldLabel>
                        {draft.selectedOptions.includes(CUSTOM_OPTION) ? (
                          <Input
                            value={draft.customInput}
                            placeholder={t('session.ask.customPlaceholder')}
                            aria-invalid={Boolean(errors[question.id])}
                            aria-describedby={errors[question.id] ? errorId : undefined}
                            onChange={(event) =>
                              update(question, { ...draft, customInput: event.target.value })
                            }
                          />
                        ) : null}
                      </FieldContent>
                    </Field>
                  ) : null}
                </div>
              ) : (
                <RadioGroup
                  value={
                    selected[0] ??
                    (draft.selectedOptions.includes(CUSTOM_OPTION) ? CUSTOM_OPTION : '')
                  }
                  aria-invalid={Boolean(errors[question.id])}
                  aria-required
                  aria-describedby={errors[question.id] ? errorId : undefined}
                  className="gap-2"
                  onValueChange={(next) =>
                    update(question, {
                      selectedOptions: [next],
                      customInput: next === CUSTOM_OPTION ? draft.customInput : ''
                    })
                  }
                >
                  {question.options.map((option, optionIndex) => (
                    <Field
                      key={option.value}
                      orientation="horizontal"
                      className="gap-2 rounded-lg border border-border/70 p-2.5 has-[[data-state=checked]]:border-primary/40 has-[[data-state=checked]]:bg-muted/50"
                    >
                      <RadioGroupItem
                        id={`question-${question.id}-${optionIndex}`}
                        value={option.value}
                      />
                      <FieldContent>
                        <FieldLabel
                          htmlFor={`question-${question.id}-${optionIndex}`}
                          className="text-xs font-normal"
                        >
                          {option.label}
                          {question.recommended === optionIndex ? (
                            <Badge variant="secondary" className="ml-1.5 text-[10px]">
                              {t('session.ask.recommended')}
                            </Badge>
                          ) : null}
                        </FieldLabel>
                        {option.description ? (
                          <FieldDescription className="text-xs">{option.description}</FieldDescription>
                        ) : null}
                      </FieldContent>
                    </Field>
                  ))}
                  {allowCustom ? (
                    <Field
                      orientation="horizontal"
                      className="gap-2 rounded-lg border border-border/70 p-2.5"
                    >
                      <RadioGroupItem
                        id={`question-${question.id}-custom`}
                        value={CUSTOM_OPTION}
                      />
                      <FieldContent>
                        <FieldLabel
                          htmlFor={`question-${question.id}-custom`}
                          className="text-xs font-normal"
                        >
                          {t('session.ask.other')}
                        </FieldLabel>
                        {draft.selectedOptions.includes(CUSTOM_OPTION) ? (
                          <Input
                            value={draft.customInput}
                            placeholder={t('session.ask.customPlaceholder')}
                            autoFocus
                            aria-invalid={Boolean(errors[question.id])}
                            aria-describedby={errors[question.id] ? errorId : undefined}
                            onChange={(event) =>
                              update(question, { ...draft, customInput: event.target.value })
                            }
                          />
                        ) : null}
                      </FieldContent>
                    </Field>
                  ) : null}
                </RadioGroup>
              )}

              {errors[question.id] ? (
                <FieldError id={errorId}>{errors[question.id]}</FieldError>
              ) : null}
            </FieldSet>
          )
        })}
      </FieldGroup>

      <div className="sticky bottom-0 z-10 flex items-center justify-between gap-2 border-t border-border/70 bg-surface pt-3">
        <p className="text-xs text-muted-foreground">
          {hasErrors ? t('session.ask.incompleteHint') : t('session.ask.shortcutHint')}
        </p>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('session.ask.cancel')}
          </Button>
          <Button type="submit">{t('session.ask.submit')}</Button>
        </div>
      </div>
    </form>
  )
}
