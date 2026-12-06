import { useState } from 'react'
import { Linking, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { HelpCircle, ShieldCheck } from 'lucide-react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import {
  Modal,
  ModalBackdrop,
  ModalContent,
} from '@/components/ui/modal'
import { Button, ButtonText } from '@/components/ui/button'
import { Input, InputField } from '@/components/ui/input'
import { Text } from '@/components/ui/text'
import { Textarea, TextareaInput } from '@/components/ui/textarea'
import type { WorkspaceClient } from '../workspace/client'
import { errorMessage } from '../workspace/client'
import type { UiAnswer, UiRequest } from '../workspace/types'
import { useChatTokens } from './chat-tokens'
import { OptionList } from './ui-request-options'
import { RequestForm } from './ui-request-form'

export const UiRequestSheet = ({
  request,
  client,
}: {
  request: UiRequest | null
  client: WorkspaceClient | null
}) => (
  <Modal
    isOpen={request !== null}
    onClose={() => undefined}
    closeOnOverlayClick={false}
  >
    <ModalBackdrop />
    <ModalContent className="absolute bottom-0 mb-0 w-full max-w-[640px] rounded-b-none rounded-t-3xl border-0 bg-card p-0">
      {request ? <UiRequestContent key={request.id} request={request} client={client} /> : null}
    </ModalContent>
  </Modal>
)

const UiRequestContent = ({
  request,
  client,
}: {
  request: UiRequest
  client: WorkspaceClient | null
}) => {
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const { primary, mutedForeground } = useChatTokens()
  const Icon = request.kind === 'approval' ? ShieldCheck : HelpCircle

  const [text, setText] = useState(request.defaultValue ?? '')
  const [selected, setSelected] = useState<string[]>([])
  const [askAnswers, setAskAnswers] = useState<Record<string, { selected: string[]; custom: string }>>(
    {},
  )
  const [questionErrors, setQuestionErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changeText = (next: string) => {
    setText(next)
    if (error) setError(null)
  }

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

  const toggleSelected = (value: string, multiple: boolean) => {
    if (error) setError(null)
    setSelected((current) => {
      if (!multiple) return current.includes(value) ? [] : [value]
      return current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value]
    })
  }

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

  const updateAnswer = (id: string, next: { selected?: string[]; custom?: string }) => {
    if (error) setError(null)
    setAskAnswers((current) => ({
      ...current,
      [id]: { ...(current[id] ?? { selected: [], custom: '' }), ...next },
    }))
    setQuestionErrors((current) => {
      if (!current[id]) return current
      const remaining = { ...current }
      delete remaining[id]
      return remaining
    })
  }

  const submitAsk = () => {
    const answers: Array<{ id: string; selectedOptions: string[]; customInput?: string }> = []
    const errors: Record<string, string> = {}
    for (const question of request.questions ?? []) {
      const draft = askAnswers[question.id]
      const customInput = draft?.custom?.trim()
      if (!draft?.selected.length && !customInput) {
        errors[question.id] = `Answer “${question.header || question.question}” first.`
        continue
      }
      answers.push({
        id: question.id,
        selectedOptions: draft?.selected ?? [],
        ...(customInput ? { customInput } : {}),
      })
    }
    setQuestionErrors(errors)
    if (Object.keys(errors).length === 0) void submit({ answers })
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
            isDisabled={submitting || !client}
            onPress={() => void submit({ confirmed: false })}
          >
            <ButtonText>Decline</ButtonText>
          </Button>
          <Button
            className="min-h-11 flex-1 rounded-xl"
            isDisabled={submitting || !client}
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
            multiple={Boolean(request.multiple)}
            onToggle={(value) => toggleSelected(value, Boolean(request.multiple))}
          />
          <Button
            className="min-h-11 rounded-xl"
            isDisabled={submitting || !client}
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
                placeholder={request.secret ? 'Secret value' : 'Type a value'}
                placeholderTextColor={mutedForeground}
                secureTextEntry={request.secret}
                autoCapitalize="none"
                autoCorrect={false}
                className="text-[15px] leading-5"
              />
            </Textarea>
          ) : (
            <Input className="min-h-11 rounded-xl bg-background">
              <InputField
                value={text}
                onChangeText={changeText}
                placeholder={request.secret ? 'Secret value' : 'Type a value'}
                placeholderTextColor={mutedForeground}
                secureTextEntry={request.secret}
                autoCapitalize="none"
                autoCorrect={false}
                className="text-[15px]"
              />
            </Input>
          )}
          <Button
            className="min-h-11 rounded-xl"
            isDisabled={submitting || !client}
            onPress={submitInput}
          >
            <ButtonText>{submitting ? 'Sending…' : 'Submit'}</ButtonText>
          </Button>
        </>
      ) : null}

      {request.method === 'ask'
        ? (request.questions ?? []).map((question) => {
            const draft = askAnswers[question.id] ?? { selected: [], custom: '' }
            return (
              <View key={question.id} className="gap-2">
                <View className="gap-0.5">
                  <Text className="text-sm font-medium text-foreground">
                    {question.header || question.question}
                  </Text>
                  {question.header ? (
                    <Text className="text-sm leading-5 text-muted-foreground">
                      {question.question}
                    </Text>
                  ) : null}
                </View>
                <OptionList
                  options={question.options}
                  selected={draft.selected}
                  multiple={Boolean(question.multiple)}
                  onToggle={(value) =>
                    updateAnswer(question.id, {
                      selected: question.multiple
                        ? draft.selected.includes(value)
                          ? draft.selected.filter((item) => item !== value)
                          : [...draft.selected, value]
                        : [value],
                    })
                  }
                />
                <Input className="min-h-11 rounded-xl bg-background">
                  <InputField
                    value={draft.custom}
                    onChangeText={(custom) => updateAnswer(question.id, { custom })}
                    placeholder="Custom answer (optional)"
                    placeholderTextColor={mutedForeground}
                    className="text-[15px]"
                  />
                </Input>
                {questionErrors[question.id] ? (
                  <Text className="text-xs text-destructive">{questionErrors[question.id]}</Text>
                ) : null}
              </View>
            )
          })
        : null}
      {request.method === 'ask' ? (
        <Button className="min-h-11 rounded-xl" isDisabled={submitting || !client} onPress={submitAsk}>
          <ButtonText>{submitting ? 'Sending…' : 'Submit'}</ButtonText>
        </Button>
      ) : null}

      {request.method === 'form' ? (
        <RequestForm
          fields={request.fields ?? []}
          disabled={!client}
          submitting={submitting}
          onSubmit={(data) => void submit({ data })}
        />
      ) : null}

      {request.method === 'open_url' ? (
        <View className="flex-row gap-2">
          <Button
            className="min-h-11 flex-1 rounded-xl"
            variant="outline"
            onPress={() => {
              if (request.url) void Linking.openURL(request.url).catch(() => undefined)
            }}
          >
            <ButtonText>Open link</ButtonText>
          </Button>
          <Button
            className="min-h-11 flex-1 rounded-xl"
            isDisabled={submitting || !client}
            onPress={() => void submit({ value: request.url ?? '' })}
          >
            <ButtonText>{submitting ? 'Sending…' : 'Continue'}</ButtonText>
          </Button>
        </View>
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
        isDisabled={submitting}
        onPress={() => void cancel()}
      >
        <ButtonText className="text-destructive">
          {submitting ? 'Sending…' : 'Cancel request'}
        </ButtonText>
      </Button>
    </KeyboardAwareScrollView>
  )
}
