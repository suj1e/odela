import { useState } from 'react'
import { Linking, Pressable, Text, TextInput, View } from 'react-native'
import { BottomSheetScrollView } from '@gorhom/bottom-sheet'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import type { WorkspaceClient } from '../workspace/client'
import { errorMessage } from '../workspace/client'
import type { UiAnswer, UiFormField, UiRequest } from '../workspace/types'

type FormValue = string | string[] | boolean

const initialFormData = (fields: UiFormField[]): Record<string, FormValue> => {
  const data: Record<string, FormValue> = {}
  for (const field of fields) {
    if (field.type === 'checkbox') {
      const defaults = (field.options ?? [])
        .filter((option) => option.checked)
        .map((option) => option.value)
      if (field.multiple) {
        data[field.name] = defaults
      } else {
        data[field.name] = field.value ?? (defaults[0] ? true : false)
      }
      continue
    }
    data[field.name] = field.value ?? ''
  }
  return data
}

export const UiRequestContent = ({
  request,
  client,
}: {
  request: UiRequest
  client: WorkspaceClient | null
}) => {
  const { theme } = useUnistyles()
  const [text, setText] = useState(request.defaultValue ?? '')
  const [selected, setSelected] = useState<string[]>([])
  const [askAnswers, setAskAnswers] = useState<Record<string, { selected: string[]; custom: string }>>(
    {},
  )
  const [formData, setFormData] = useState<Record<string, FormValue>>(() =>
    initialFormData(request.fields ?? []),
  )
  const optionButtonStyle = (active: boolean) => ({
    borderColor: active ? theme.colors.brand : theme.colors.borderSubtle,
    backgroundColor: active ? theme.colors.brandSoft : 'transparent',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (answer: UiAnswer) => {
    if (!client || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await client.respondToUi(request.sessionId, request.id, 'submit', answer)
    } catch (failure) {
      setError(errorMessage(failure))
      setSubmitting(false)
    }
  }

  const cancel = async () => {
    if (!client || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await client.respondToUi(request.sessionId, request.id, 'cancel')
    } catch (failure) {
      setError(errorMessage(failure))
      setSubmitting(false)
    }
  }

  const toggle = (value: string, multiple: boolean) => {
    setSelected((current) => {
      if (!multiple) return [value]
      return current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value]
    })
  }

  const renderOptions = (multiple: boolean) => (
    <View style={styles.options}>
      {(request.options ?? []).map((option) => {
        const isSelected = selected.includes(option.value)
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            onPress={() => toggle(option.value, multiple)}
            style={({ pressed }) => [
              styles.option,
              optionButtonStyle(isSelected),
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.optionLabel}>{option.label}</Text>
            {option.description ? <Text style={styles.optionDesc}>{option.description}</Text> : null}
          </Pressable>
        )
      })}
    </View>
  )

  const submitSelection = () => {
    if (selected.length === 0) {
      setError('Choose an option first.')
      return
    }
    void submit({ value: selected[0] })
  }

  const submitInput = () => {
    if (!text.trim()) {
      setError('Enter a value first.')
      return
    }
    void submit({ value: text })
  }

  const submitAsk = () => {
    const answers = (request.questions ?? []).map((question) => {
      const draft = askAnswers[question.id]
      const customInput = draft?.custom?.trim()
      if (!draft?.selected.length && !customInput) {
        throw new Error(`Answer "${question.header || question.question}" first.`)
      }
      return {
        id: question.id,
        selectedOptions: draft?.selected ?? [],
        ...(customInput ? { customInput } : {}),
      }
    })
    try {
      void submit({ answers })
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const submitForm = () => {
    for (const field of request.fields ?? []) {
      if (!field.required) continue
      const value = formData[field.name]
      if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) {
        setError(`${field.label || field.name} is required.`)
        return
      }
    }
    void submit({ data: formData })
  }

  const renderFormField = (field: UiFormField) => {
    const value = formData[field.name]
    if (field.type === 'hidden') return null
    if (field.type === 'text' || field.type === 'textarea') {
      return (
        <View key={field.name} style={styles.field}>
          <Text style={styles.fieldLabel}>
            {field.label || field.name}
            {field.required ? ' *' : ''}
          </Text>
          <TextInput
            value={typeof value === 'string' ? value : ''}
            onChangeText={(next) => setFormData((current) => ({ ...current, [field.name]: next }))}
            placeholder={field.placeholder}
            placeholderTextColor={theme.colors.textFaint}
            editable={!field.disabled}
            multiline={field.type === 'textarea'}
            secureTextEntry={field.inputType === 'password'}
            keyboardType={field.inputType === 'number' ? 'numeric' : 'default'}
            style={[styles.input, field.type === 'textarea' && styles.textarea]}
          />
        </View>
      )
    }

    if (field.type === 'checkbox') {
      const checked = field.multiple
        ? Array.isArray(value)
          ? value
          : []
        : value === true
      return (
        <View key={field.name} style={styles.field}>
          <Text style={styles.fieldLabel}>{field.label || field.name}</Text>
          <View style={styles.options}>
            {(field.options ?? []).map((option) => {
              const isChecked = Array.isArray(checked)
                ? checked.includes(option.value)
                : checked
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isChecked }}
                  onPress={() => {
                    setFormData((current) => {
                      if (!field.multiple) return { ...current, [field.name]: !isChecked }
                      const list = Array.isArray(current[field.name])
                        ? (current[field.name] as string[])
                        : []
                      return {
                        ...current,
                        [field.name]: list.includes(option.value)
                          ? list.filter((item) => item !== option.value)
                          : [...list, option.value],
                      }
                    })
                  }}
                  style={({ pressed }) => [
                    styles.option,
                    optionButtonStyle(Boolean(isChecked)),
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.optionLabel}>{option.label ?? option.value}</Text>
                </Pressable>
              )
            })}
          </View>
        </View>
      )
    }

    return (
      <View key={field.name} style={styles.field}>
        <Text style={styles.fieldLabel}>{field.label || field.name}</Text>
        <View style={styles.options}>
          {(field.options ?? []).map((option) => {
            const isSelected = value === option.value
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() =>
                  setFormData((current) => ({ ...current, [field.name]: option.value }))
                }
                style={({ pressed }) => [
                  styles.option,
                  optionButtonStyle(isSelected),
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.optionLabel}>{option.label ?? option.value}</Text>
              </Pressable>
            )
          })}
        </View>
      </View>
    )
  }

  return (
    <BottomSheetScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.kind}>
        {request.kind === 'approval' ? 'Approval' : 'Question'} · {request.method}
      </Text>
      <Text style={styles.title}>{request.title}</Text>
      {request.message ? <Text style={styles.message}>{request.message}</Text> : null}

      {request.method === 'confirm' ? (
        <View style={styles.actionsRow}>
          <Pressable
            disabled={submitting}
            accessibilityRole="button"
            onPress={() => void submit({ confirmed: true })}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Confirm</Text>
          </Pressable>
          <Pressable
            disabled={submitting}
            accessibilityRole="button"
            onPress={() => void submit({ confirmed: false })}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>Decline</Text>
          </Pressable>
        </View>
      ) : null}

      {request.method === 'select' ? (
        <>
          {renderOptions(Boolean(request.multiple))}
          <Pressable
            disabled={submitting}
            accessibilityRole="button"
            onPress={submitSelection}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Submit</Text>
          </Pressable>
        </>
      ) : null}

      {request.method === 'input' || request.method === 'editor' ? (
        <>
          <TextInput
            value={text}
            onChangeText={setText}
            defaultValue={request.defaultValue}
            placeholder={request.secret ? 'Secret value' : 'Type a value'}
            placeholderTextColor={theme.colors.textFaint}
            secureTextEntry={request.secret}
            multiline={request.method === 'editor'}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, request.method === 'editor' && styles.textarea]}
          />
          <Pressable
            disabled={submitting}
            accessibilityRole="button"
            onPress={submitInput}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Submit</Text>
          </Pressable>
        </>
      ) : null}

      {request.method === 'ask'
        ? (request.questions ?? []).map((question) => {
            const draft = askAnswers[question.id] ?? { selected: [], custom: '' }
            return (
              <View key={question.id} style={styles.field}>
                <Text style={styles.fieldLabel}>
                  {question.header || question.question}
                  {question.header ? '' : ' *'}
                </Text>
                {question.header ? <Text style={styles.message}>{question.question}</Text> : null}
                <View style={styles.options}>
                  {question.options.map((option) => {
                    const isSelected = draft.selected.includes(option.value)
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        onPress={() =>
                          setAskAnswers((current) => {
                            const next = current[question.id] ?? { selected: [], custom: '' }
                            const selectedOptions = question.multiple
                              ? isSelected
                                ? next.selected.filter((item) => item !== option.value)
                                : [...next.selected, option.value]
                              : [option.value]
                            return {
                              ...current,
                              [question.id]: { ...next, selected: selectedOptions },
                            }
                          })
                        }
                        style={({ pressed }) => [
                          styles.option,
                          optionButtonStyle(isSelected),
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.optionLabel}>{option.label}</Text>
                        {option.description ? (
                          <Text style={styles.optionDesc}>{option.description}</Text>
                        ) : null}
                      </Pressable>
                    )
                  })}
                </View>
                <TextInput
                  value={draft.custom}
                  onChangeText={(custom) =>
                    setAskAnswers((current) => ({
                      ...current,
                      [question.id]: { ...(current[question.id] ?? { selected: [] }), custom },
                    }))
                  }
                  placeholder="Custom answer (optional)"
                  placeholderTextColor={theme.colors.textFaint}
                  style={styles.input}
                />
              </View>
            )
          })
        : null}
      {request.method === 'ask' ? (
        <Pressable
          disabled={submitting}
          accessibilityRole="button"
          onPress={submitAsk}
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
        >
          <Text style={styles.primaryText}>Submit</Text>
        </Pressable>
      ) : null}

      {request.method === 'form' ? (
        <>
          {(request.fields ?? []).map(renderFormField)}
          <Pressable
            disabled={submitting}
            accessibilityRole="button"
            onPress={submitForm}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Submit</Text>
          </Pressable>
        </>
      ) : null}

      {request.method === 'open_url' ? (
        <View style={styles.actionsRow}>
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              if (request.url) void Linking.openURL(request.url).catch(() => undefined)
            }}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Open link</Text>
          </Pressable>
          <Pressable
            disabled={submitting}
            accessibilityRole="button"
            onPress={() => void submit({ value: request.url ?? '' })}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>Continue</Text>
          </Pressable>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        disabled={submitting}
        onPress={() => void cancel()}
        style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
      >
        <Text style={styles.cancelText}>{submitting ? 'Sending…' : 'Cancel request'}</Text>
      </Pressable>
    </BottomSheetScrollView>
  )
}

const styles = StyleSheet.create((theme) => ({
  content: {
    paddingHorizontal: theme.spacing.xl,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.md,
  },
  kind: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.typography.heading,
    fontWeight: '700',
  },
  message: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.label,
    lineHeight: 20,
  },
  options: {
    gap: theme.spacing.sm,
  },
  option: {
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    gap: 2,
  },
  optionLabel: {
    color: theme.colors.text,
    fontSize: theme.typography.body,
  },
  optionDesc: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.caption,
  },
  field: {
    gap: theme.spacing.sm,
  },
  fieldLabel: {
    color: theme.colors.text,
    fontSize: theme.typography.label,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.canvas,
    color: theme.colors.text,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    fontSize: theme.typography.body,
  },
  textarea: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  primary: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: theme.colors.brand,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
  },
  primaryText: {
    color: theme.colors.onBrand,
    fontWeight: '700',
    fontSize: theme.typography.body,
  },
  secondary: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
  },
  secondaryText: {
    color: theme.colors.text,
    fontWeight: '600',
    fontSize: theme.typography.body,
  },
  cancel: {
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  cancelText: {
    color: theme.colors.danger,
    fontWeight: '600',
    fontSize: theme.typography.label,
  },
  error: {
    color: theme.colors.danger,
    fontSize: theme.typography.label,
  },
  pressed: {
    opacity: 0.75,
  },
}))
