import { useEffect, useState } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { HelpCircle, ShieldCheck } from 'lucide-react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import { Modal, ModalBackdrop, ModalContent } from '@/components/ui/modal'
import { Button, ButtonText } from '@/components/ui/button'
import { Input, InputField } from '@/components/ui/input'
import { Text } from '@/components/ui/text'
import { Textarea, TextareaInput } from '@/components/ui/textarea'
import type { WorkspaceClient } from '../workspace/client'
import { errorMessage } from '../workspace/client'
import type { UiAnswer, UiRequest } from '../workspace/types'
import { useChatTokens } from './chat-tokens'
import { OptionList } from './ui-request-options'

export const UiRequestSheet = ({
  request,
  total,
  client,
}: {
  request: UiRequest | null
  total: number
  client: WorkspaceClient | null
}) => (
  <Modal isOpen={request !== null} onClose={() => undefined} closeOnOverlayClick={false}>
    <ModalBackdrop />
    <ModalContent className="absolute bottom-0 mb-0 w-full max-w-[640px] rounded-b-none rounded-t-3xl border-0 bg-card p-0">
      {request ? (
        <UiRequestContent key={request.id} request={request} total={total} client={client} />
      ) : null}
    </ModalContent>
  </Modal>
)

const UiRequestContent = ({
  request,
  total,
  client,
}: {
  request: UiRequest
  total: number
  client: WorkspaceClient | null
}) => {
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const { primary, mutedForeground } = useChatTokens()
  const Icon = request.kind === 'approval' ? ShieldCheck : HelpCircle

  const [text, setText] = useState(request.method === 'editor' ? request.defaultValue ?? '' : '')
  const [selected, setSelected] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const remaining = (() => {
    if (!request.timeoutMs || request.timeoutMs <= 0) return null
    const deadline = Date.parse(request.createdAt) + request.timeoutMs
    return Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null
  })()
  const expired = remaining === 0
  const disabled = submitting || !client || expired

  useEffect(() => {
    if (request.timeoutMs == null || request.timeoutMs <= 0) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [request.timeoutMs])

  const changeText = (next: string) => {
    setText(next)
    if (error) setError(null)
  }

  const submit = async (answer: UiAnswer) => {
    if (disabled) return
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
    if (disabled) return
    setSubmitting(true)
    setError(null)
    try {
      await client.respondToUi(request.sessionId, request.id, 'cancel')
    } catch (failure) {
      setError(errorMessage(failure))
      setSubmitting(false)
    }
  }

  const submitSelection = () => {
    if (selected.length === 0) {
      setError('Choose an option first.')
      return
    }
    void submit({ value: selected[0] })
  }

  const submitInput = () => {
    void submit({ value: text })
  }

  return (
    <KeyboardAwareScrollView
      style={{ maxHeight: Math.min(height * 0.68, 620) }}
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: Math.max(24, insets.bottom + 12),
        gap: 16,
      }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      bottomOffset={16}
    >
      <View className="gap-1.5">
        <View className="flex-row items-start gap-2">
          <Icon size={19} color={primary} style={{ marginTop: 2 }} />
          <Text
            accessibilityRole="header"
            className="flex-1 text-[19px] font-semibold leading-6 text-foreground"
          >
            {request.title}
          </Text>
        </View>
        <View className="flex-row items-center gap-2">
          {total > 1 ? (
            <Text className="text-[11px] text-muted-foreground">1 / {total}</Text>
          ) : null}
          {remaining !== null ? (
            <Text
              className={
                expired
                  ? 'text-[11px] text-destructive'
                  : remaining <= 5
                    ? 'text-[11px] text-destructive'
                    : 'text-[11px] text-muted-foreground'
              }
            >
              {expired ? 'Expired' : `${remaining}s`}
            </Text>
          ) : null}
        </View>
        {request.message ? (
          <Text selectable className="text-sm leading-5 text-muted-foreground">
            {request.message}
          </Text>
        ) : null}
      </View>

      {request.method === 'confirm' ? (
        <View className="flex-row gap-2">
          <Button
            className="min-h-11 flex-1 rounded-xl"
            variant="outline"
            isDisabled={disabled}
            onPress={() => void submit({ confirmed: false })}
          >
            <ButtonText>Decline</ButtonText>
          </Button>
          <Button
            className="min-h-11 flex-1 rounded-xl"
            isDisabled={disabled}
            onPress={() => void submit({ confirmed: true })}
          >
            <ButtonText>{submitting ? 'Sending…' : 'Confirm'}</ButtonText>
          </Button>
        </View>
      ) : null}

      {request.method === 'select' ? (
        <>
          <OptionList
            options={request.options ?? []}
            selected={selected}
            multiple={false}
            onToggle={(value) => {
              if (expired) return
              setError(null)
              setSelected([value])
            }}
          />
          <Button
            className="min-h-11 rounded-xl"
            isDisabled={disabled || selected.length === 0}
            onPress={submitSelection}
          >
            <ButtonText>{submitting ? 'Sending…' : 'Submit'}</ButtonText>
          </Button>
        </>
      ) : null}

      {request.method === 'input' || request.method === 'editor' ? (
        <>
          {request.method === 'editor' ? (
            <Textarea className="h-32 rounded-xl bg-background">
              <TextareaInput
                value={text}
                onChangeText={changeText}
                placeholder={request.placeholder ?? 'Type a value'}
                placeholderTextColor={mutedForeground}
                editable={!disabled}
                className="text-[15px] leading-5"
              />
            </Textarea>
          ) : (
            <Input className="min-h-11 rounded-xl bg-background">
              <InputField
                value={text}
                onChangeText={changeText}
                placeholder={request.placeholder ?? 'Type a value'}
                placeholderTextColor={mutedForeground}
                editable={!disabled}
                className="text-[15px]"
              />
            </Input>
          )}
          <Button
            className="min-h-11 rounded-xl"
            isDisabled={disabled}
            onPress={submitInput}
          >
            <ButtonText>{submitting ? 'Sending…' : 'Submit'}</ButtonText>
          </Button>
        </>
      ) : null}

      {error ? (
        <View className="rounded-xl bg-destructive/10 px-3 py-2">
          <Text selectable className="text-sm leading-5 text-destructive">
            {error}
          </Text>
        </View>
      ) : null}

      <Button
        variant="ghost"
        className="min-h-11 rounded-xl"
        isDisabled={disabled}
        onPress={() => void cancel()}
      >
        <ButtonText className="text-destructive">
          {submitting ? 'Sending…' : 'Cancel request'}
        </ButtonText>
      </Button>
    </KeyboardAwareScrollView>
  )
}
