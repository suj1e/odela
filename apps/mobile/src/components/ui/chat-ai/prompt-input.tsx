import { createContext, useContext, type ReactNode } from 'react'
import { View } from 'react-native'

import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Textarea, TextareaInput } from '@/components/ui/textarea'
import { useChatTokens } from '@/components/chat-tokens'
import { Send } from 'lucide-react-native'

type PromptContextValue = {
  value: string
  onChangeText: (value: string) => void
  onSubmit: (value: string) => void
  disabled: boolean
  busy: boolean
  placeholder: string
}

const PromptContext = createContext<PromptContextValue | null>(null)

const usePrompt = (): PromptContextValue => {
  const context = useContext(PromptContext)
  if (!context) throw new Error('PromptInput components must be used inside PromptInput')
  return context
}

export type PromptInputProps = {
  value: string
  onChangeText: (value: string) => void
  onSubmit: (value: string) => void
  disabled?: boolean
  busy?: boolean
  placeholder?: string
  children: ReactNode
  className?: string
}

/** Controlled composer: the screen owns the draft so failures keep the text. */
export const PromptInput = ({
  value,
  onChangeText,
  onSubmit,
  disabled = false,
  busy = false,
  placeholder = 'Ask odela…',
  children,
  className,
}: PromptInputProps) => (
  <PromptContext.Provider value={{ value, onChangeText, onSubmit, disabled, busy, placeholder }}>
    <View
      className={`flex-row items-end rounded-[26px] border border-border bg-card px-1.5 py-1.5 ${className ?? ''}`}
    >
      {children}
    </View>
  </PromptContext.Provider>
)

export const PromptInputBody = ({ children, className }: { children: ReactNode; className?: string }) => (
  <View className={`flex-1 flex-row items-end gap-1 ${className ?? ''}`}>{children}</View>
)

export const PromptInputTextarea = ({ editable = true }: { editable?: boolean }) => {
  const { value, onChangeText, disabled, placeholder } = usePrompt()
  const { mutedForeground } = useChatTokens()
  return (
    <Textarea
      isDisabled={disabled || !editable}
      className="h-auto max-h-32 min-h-11 flex-1 border-0 bg-transparent px-0"
    >
      <TextareaInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={mutedForeground}
        className="min-h-11 px-3 py-2.5 text-[15px] leading-5 text-foreground"
        textAlignVertical="top"
      />
    </Textarea>
  )
}

export const PromptInputSubmit = ({ accessibilityLabel = 'Send prompt' }: { accessibilityLabel?: string }) => {
  const { value, onSubmit, disabled, busy } = usePrompt()
  const { primaryForeground } = useChatTokens()
  const sendDisabled = disabled || busy || value.trim().length === 0

  return (
    <Button
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: sendDisabled, busy }}
      isDisabled={sendDisabled}
      size="icon"
      className="h-11 w-11 rounded-full"
      onPress={() => onSubmit(value)}
    >
      {busy ? (
        <Spinner size="small" color={primaryForeground} />
      ) : (
        <Send size={18} color={primaryForeground} />
      )}
    </Button>
  )
}
