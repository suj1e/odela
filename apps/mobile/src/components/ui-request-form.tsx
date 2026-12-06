import { useState } from 'react'
import { View } from 'react-native'

import { Button, ButtonText } from '@/components/ui/button'
import { Checkbox, CheckboxIndicator, CheckboxLabel } from '@/components/ui/checkbox'
import {
  FormControl,
  FormControlError,
  FormControlErrorText,
  FormControlLabel,
  FormControlLabelText,
} from '@/components/ui/form-control'
import { Input, InputField } from '@/components/ui/input'
import { Radio, RadioGroup, RadioLabel } from '@/components/ui/radio'
import { Switch } from '@/components/ui/switch'
import { Textarea, TextareaInput } from '@/components/ui/textarea'
import { Text } from '@/components/ui/text'
import type { UiFormField } from '../workspace/types'
import { useChatTokens } from './chat-tokens'
import { CheckboxMark, RadioMark, optionRowClass } from './ui-request-options'

export type FormValue = string | string[] | boolean

const initialFormData = (fields: UiFormField[]): Record<string, FormValue> => {
  const data: Record<string, FormValue> = {}
  for (const field of fields) {
    if (field.type === 'checkbox') {
      const defaults = (field.options ?? [])
        .filter((option) => option.checked)
        .map((option) => option.value)
      const checkedByDefault =
        field.value === 'true' || field.value === '1' || field.value === 'yes' || Boolean(defaults[0])
      data[field.name] = field.multiple ? defaults : checkedByDefault
      continue
    }
    const defaults = (field.options ?? [])
      .filter((option) => option.checked)
      .map((option) => option.value)
    data[field.name] = field.value ?? defaults[0] ?? ''
  }
  return data
}

export const RequestForm = ({
  fields,
  disabled,
  submitting,
  onSubmit,
}: {
  fields: UiFormField[]
  disabled: boolean
  submitting: boolean
  onSubmit: (data: Record<string, FormValue>) => void
}) => {
  const { primary, primaryForeground, border, mutedForeground } = useChatTokens()
  const [formData, setFormData] = useState<Record<string, FormValue>>(() =>
    initialFormData(fields),
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const setField = (name: string, value: FormValue) => {
    setFormData((current) => ({ ...current, [name]: value }))
    setFieldErrors((current) => {
      if (!current[name]) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }

  const submitForm = () => {
    const errors: Record<string, string> = {}
    for (const field of fields) {
      if (!field.required) continue
      const value = formData[field.name]
      const missing =
        value === undefined ||
        value === '' ||
        value === false ||
        (Array.isArray(value) && value.length === 0)
      if (missing) errors[field.name] = `${field.label || field.name} is required.`
    }
    setFieldErrors(errors)
    if (Object.keys(errors).length === 0) onSubmit(formData)
  }

  const renderField = (field: UiFormField) => {
    const value = formData[field.name]
    const label = field.label || field.name

    if (field.type === 'hidden') return null

    if (field.type === 'text' || field.type === 'textarea') {
      return (
        <FormControl
          key={field.name}
          isRequired={field.required}
          isDisabled={field.disabled}
          isInvalid={Boolean(fieldErrors[field.name])}
        >
          <FormControlLabel>
            <FormControlLabelText>{label}</FormControlLabelText>
          </FormControlLabel>
          {field.type === 'textarea' ? (
            <Textarea className="mt-1.5 h-24 rounded-xl bg-background" isDisabled={field.disabled}>
              <TextareaInput
                value={typeof value === 'string' ? value : ''}
                onChangeText={(next) => setField(field.name, next)}
                placeholder={field.placeholder}
                placeholderTextColor={mutedForeground}
                className="text-[15px] leading-5"
              />
            </Textarea>
          ) : (
            <Input className="mt-1.5 min-h-11 rounded-xl bg-background" isDisabled={field.disabled}>
              <InputField
                value={typeof value === 'string' ? value : ''}
                onChangeText={(next) => setField(field.name, next)}
                placeholder={field.placeholder}
                placeholderTextColor={mutedForeground}
                secureTextEntry={field.inputType === 'password'}
                keyboardType={field.inputType === 'number' ? 'numeric' : 'default'}
                className="text-[15px]"
              />
            </Input>
          )}
          {fieldErrors[field.name] ? (
            <FormControlError>
              <FormControlErrorText>{fieldErrors[field.name]}</FormControlErrorText>
            </FormControlError>
          ) : null}
        </FormControl>
      )
    }

    if (field.type === 'checkbox') {
      const options = field.options ?? []
      const checked = field.multiple ? (Array.isArray(value) ? value : []) : value === true

      if (!field.multiple && options.length <= 1) {
        return (
          <View key={field.name} className="min-h-11 flex-row items-center justify-between gap-4 py-1">
            <Text className="flex-1 text-sm font-medium text-foreground">
              {options[0]?.label ?? label}
            </Text>
            <Switch
              value={checked as boolean}
              onValueChange={(next) => setField(field.name, next)}
              disabled={field.disabled}
              accessibilityLabel={options[0]?.label ?? label}
              trackColor={{ false: border, true: primary }}
              thumbColor={checked ? primaryForeground : undefined}
              ios_backgroundColor={border}
            />
          </View>
        )
      }

      return (
        <View key={field.name} className="gap-2">
          <Text className="text-sm font-medium text-foreground">{label}</Text>
          {options.map((option) => {
            const isChecked = Array.isArray(checked) ? checked.includes(option.value) : checked
            return (
              <Checkbox
                key={option.value}
                value={option.value}
                isChecked={isChecked}
                isDisabled={field.disabled || option.disabled}
                onChange={() => {
                  if (!field.multiple) {
                    setField(field.name, !isChecked)
                    return
                  }
                  const list = Array.isArray(value) ? value : []
                  setField(
                    field.name,
                    list.includes(option.value)
                      ? list.filter((item) => item !== option.value)
                      : [...list, option.value],
                  )
                }}
                className={optionRowClass(Boolean(isChecked))}
              >
                <CheckboxIndicator className="mt-0.5">
                  <CheckboxMark checked={Boolean(isChecked)} color={primaryForeground} />
                </CheckboxIndicator>
                <CheckboxLabel>{option.label ?? option.value}</CheckboxLabel>
              </Checkbox>
            )
          })}
          {fieldErrors[field.name] ? (
            <Text className="text-xs text-destructive">{fieldErrors[field.name]}</Text>
          ) : null}
        </View>
      )
    }

    return (
      <View key={field.name} className="gap-2">
        <Text className="text-sm font-medium text-foreground">{label}</Text>
        <RadioGroup
          value={typeof value === 'string' ? value : ''}
          onChange={(next) => setField(field.name, String(next))}
          isDisabled={field.disabled}
          className="gap-2"
        >
          {(field.options ?? []).map((option) => {
            const isSelected = value === option.value
            return (
              <Radio
                key={option.value}
                value={option.value}
                isDisabled={option.disabled}
                className={optionRowClass(isSelected)}
              >
                <RadioMark checked={isSelected} />
                <RadioLabel>{option.label ?? option.value}</RadioLabel>
              </Radio>
            )
          })}
        </RadioGroup>
        {fieldErrors[field.name] ? (
          <Text className="text-xs text-destructive">{fieldErrors[field.name]}</Text>
        ) : null}
      </View>
    )
  }

  return (
    <View className="gap-4">
      {fields.map(renderField)}
      <Button
        className="min-h-11 rounded-xl"
        isDisabled={submitting || disabled}
        onPress={submitForm}
      >
        <ButtonText>{submitting ? 'Sending…' : 'Submit'}</ButtonText>
      </Button>
    </View>
  )
}
