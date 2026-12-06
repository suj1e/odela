import { View } from 'react-native'
import { Check } from 'lucide-react-native'

import {
  Checkbox,
  CheckboxIndicator,
  CheckboxLabel,
} from '@/components/ui/checkbox'
import { Radio, RadioGroup, RadioIndicator, RadioLabel } from '@/components/ui/radio'
import { Text } from '@/components/ui/text'
import type { UiOption } from '../workspace/types'
import { useChatTokens } from './chat-tokens'

export const optionRowClass = (active: boolean) =>
  `min-h-11 w-full items-start gap-3 rounded-xl border p-3 ${
    active ? 'border-primary bg-primary/5' : 'border-border bg-background'
  }`

export const CheckboxMark = ({ checked, color }: { checked: boolean; color?: string }) =>
  checked ? <Check size={12} color={color} /> : null

export const RadioMark = ({ checked }: { checked: boolean }) => (
  <RadioIndicator className={`mt-0.5 ${checked ? 'border-primary' : ''}`}>
    {checked ? <View className="h-2 w-2 rounded-full bg-primary" /> : null}
  </RadioIndicator>
)

export const OptionList = ({
  options,
  selected,
  multiple,
  onToggle,
}: {
  options: UiOption[]
  selected: string[]
  multiple: boolean
  onToggle: (value: string) => void
}) => {
  const { primaryForeground } = useChatTokens()

  if (!multiple) {
    return (
      <RadioGroup
        value={selected[0] ?? ''}
        onChange={(value) => onToggle(String(value))}
        className="gap-2"
      >
        {options.map((option) => {
          const active = selected.includes(option.value)
          return (
            <Radio key={option.value} value={option.value} className={optionRowClass(active)}>
              <RadioMark checked={active} />
              <View className="flex-1 gap-0.5">
                <RadioLabel>{option.label}</RadioLabel>
                {option.description ? (
                  <Text className="text-xs leading-4 text-muted-foreground">{option.description}</Text>
                ) : null}
              </View>
            </Radio>
          )
        })}
      </RadioGroup>
    )
  }

  return (
    <View className="gap-2">
      {options.map((option) => {
        const active = selected.includes(option.value)
        return (
          <Checkbox
            key={option.value}
            value={option.value}
            isChecked={active}
            onChange={() => onToggle(option.value)}
            className={optionRowClass(active)}
          >
            <CheckboxIndicator className="mt-0.5">
              <CheckboxMark checked={active} color={primaryForeground} />
            </CheckboxIndicator>
            <View className="flex-1 gap-0.5">
              <CheckboxLabel>{option.label}</CheckboxLabel>
              {option.description ? (
                <Text className="text-xs leading-4 text-muted-foreground">{option.description}</Text>
              ) : null}
            </View>
          </Checkbox>
        )
      })}
    </View>
  )
}
