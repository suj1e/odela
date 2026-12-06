import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Linking, Platform, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, CameraOff, Link2, QrCode, ScanLine, ShieldCheck } from 'lucide-react-native'
import { useCSSVariable } from 'uniwind'

import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/components/ui/button'
import { Divider } from '@/components/ui/divider'
import {
  FormControl,
  FormControlError,
  FormControlErrorText,
  FormControlLabel,
  FormControlLabelText,
} from '@/components/ui/form-control'
import { Heading } from '@/components/ui/heading'
import { HStack } from '@/components/ui/hstack'
import { Input, InputField } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Text } from '@/components/ui/text'
import { VStack } from '@/components/ui/vstack'
import { usePairStore } from '@/store/pair-store'
import { buildManualPair, parsePairJson, type PairPayload } from '@/workspace/pair'

const manualSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .min(1, 'Relay URL is required.')
    .refine((value) => /^https?:\/\/[^\s/]+/i.test(value), 'Use an http:// or https:// URL.'),
  token: z.string().trim().min(8, 'Paste the pairing token.'),
})

type ManualForm = z.infer<typeof manualSchema>

export default function PairScreen() {
  const router = useRouter()
  const save = usePairStore((state) => state.save)
  const [permission, requestPermission] = useCameraPermissions()
  const [scanPaused, setScanPaused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const scanLock = useRef(false)

  const [primaryColor, mutedColor, destructiveColor, foregroundColor, onPrimaryColor] =
    useCSSVariable([
      '--color-primary',
      '--color-muted-foreground',
      '--color-destructive',
      '--color-foreground',
      '--color-primary-foreground',
    ]) as [string | undefined, string | undefined, string | undefined, string | undefined, string | undefined]

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ManualForm>({
    resolver: zodResolver(manualSchema),
    defaultValues: { baseUrl: '', token: '' },
  })

  const connect = async (pair: PairPayload) => {
    setBusy(true)
    setError(null)
    try {
      await save(pair)
      router.replace('/sessions')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the pairing.')
      setBusy(false)
    }
  }

  const handleScanned = (data: string) => {
    if (scanLock.current) return
    scanLock.current = true
    setScanPaused(true)
    setError(null)
    try {
      void connect(parsePairJson(data))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'That QR code is not an odela pairing code.')
      scanLock.current = false
    }
  }

  const onSubmit = handleSubmit(async (values) => {
    try {
      await connect(buildManualPair(values.baseUrl, values.token))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Check the relay URL and token.')
    }
  })

  const pastePairingJson = async () => {
    setError(null)
    try {
      const text = await Clipboard.getStringAsync()
      if (!text.trim()) {
        setError('Clipboard is empty.')
        return
      }
      await connect(parsePairJson(text))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Clipboard does not contain a pairing payload.')
    }
  }

  const resumeScanning = () => {
    scanLock.current = false
    setScanPaused(false)
    setError(null)
  }

  const requestCameraAccess = () => {
    if (!permission) return
    if (permission.canAskAgain) {
      void requestPermission()
    } else {
      void Linking.openSettings()
    }
  }

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            className="flex-1"
            contentContainerClassName="gap-6 px-5 pb-10 pt-4"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            showsVerticalScrollIndicator={false}
          >
            <VStack className="gap-4 pt-2">
              <View className="h-14 w-14 items-center justify-center rounded-2xl border border-border bg-secondary">
                <QrCode size={26} color={primaryColor} strokeWidth={1.8} />
              </View>
              <VStack className="gap-2">
                <Heading size="xl">Pair with odela</Heading>
                <Text size="md" className="leading-6 text-muted-foreground">
                  Scan the QR code from the odela desktop app, or enter the relay URL and pairing
                  token by hand.
                </Text>
                <HStack className="items-center gap-1.5 pt-0.5">
                  <ShieldCheck size={13} color={mutedColor} />
                  <Text size="xs" className="flex-1 text-muted-foreground">
                    Pairs directly with your desktop over the local network.
                  </Text>
                </HStack>
              </VStack>
            </VStack>

            <View className="overflow-hidden rounded-2xl border border-border bg-card">
              {!permission ? (
                <VStack className="h-[280px] items-center justify-center gap-3 px-6">
                  <Spinner color={primaryColor} />
                  <Text size="sm" className="text-muted-foreground">
                    Preparing camera…
                  </Text>
                </VStack>
              ) : permission.granted ? (
                <>
                  <View className="h-[280px] w-full bg-foreground/5">
                    <CameraView
                      style={{ flex: 1 }}
                      facing="back"
                      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                      onBarcodeScanned={
                        scanPaused || busy ? undefined : ({ data }) => handleScanned(data)
                      }
                    />
                    <View pointerEvents="none" className="absolute inset-0">
                      <View className="absolute left-[18%] top-12 h-6 w-6 rounded-tl-md border-l-[3px] border-t-[3px] border-primary" />
                      <View className="absolute right-[18%] top-12 h-6 w-6 rounded-tr-md border-r-[3px] border-t-[3px] border-primary" />
                      <View className="absolute bottom-12 left-[18%] h-6 w-6 rounded-bl-md border-b-[3px] border-l-[3px] border-primary" />
                      <View className="absolute bottom-12 right-[18%] h-6 w-6 rounded-br-md border-b-[3px] border-r-[3px] border-primary" />
                    </View>
                    {scanPaused ? (
                      <View className="absolute inset-x-0 bottom-4 items-center">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="min-h-11 rounded-full px-4 data-[active=true]:scale-[0.98]"
                          accessibilityLabel="Scan again"
                          isDisabled={busy}
                          onPress={resumeScanning}
                        >
                          <ButtonIcon as={ScanLine} color={foregroundColor} width={16} height={16} />
                          <ButtonText>Scan again</ButtonText>
                        </Button>
                      </View>
                    ) : null}
                  </View>
                  <HStack className="items-center gap-2 border-t border-border px-4 py-3">
                    <View className="h-1.5 w-1.5 rounded-full bg-primary" />
                    <Text size="xs" className="flex-1 text-muted-foreground">
                      {scanPaused
                        ? 'Scanner paused. Scan again or enter the details below.'
                        : 'Hold the QR code inside the frame.'}
                    </Text>
                  </HStack>
                </>
              ) : (
                <VStack className="h-[280px] items-center justify-center gap-3 px-6">
                  <View className="h-12 w-12 items-center justify-center rounded-full bg-secondary">
                    <CameraOff size={22} color={mutedColor} />
                  </View>
                  <VStack className="items-center gap-1">
                    <Heading size="sm">Camera access is off</Heading>
                    <Text size="sm" className="text-center leading-5 text-muted-foreground">
                      odela only uses the camera to read the pairing QR code.
                    </Text>
                  </VStack>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11 px-4 data-[active=true]:scale-[0.98]"
                    onPress={requestCameraAccess}
                  >
                    <ButtonText>
                      {permission.canAskAgain ? 'Allow camera' : 'Open system settings'}
                    </ButtonText>
                  </Button>
                  {!permission.canAskAgain ? (
                    <Text size="xs" className="text-center leading-4 text-muted-foreground">
                      {Platform.OS === 'android'
                        ? 'Camera permission was denied. Enable it in Android settings, then return here.'
                        : 'Camera permission was denied. Enable camera access in system settings, then return here.'}
                    </Text>
                  ) : null}
                </VStack>
              )}
            </View>

            {error ? (
              <HStack
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                className="items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5"
              >
                <AlertCircle size={16} color={destructiveColor} />
                <Text size="sm" selectable className="flex-1 leading-5 text-destructive">
                  {error}
                </Text>
              </HStack>
            ) : null}

            <Button
              variant="outline"
              size="lg"
              className="min-h-12 data-[active=true]:scale-[0.99]"
              isDisabled={busy}
              onPress={() => void pastePairingJson()}
            >
              <ButtonIcon as={Link2} color={foregroundColor} width={16} height={16} />
              <ButtonText className="text-base">Paste pairing JSON</ButtonText>
            </Button>

            <HStack className="items-center gap-3">
              <Divider className="flex-1" />
              <Text size="xs" className="text-muted-foreground">
                or enter details manually
              </Text>
              <Divider className="flex-1" />
            </HStack>

            <VStack className="gap-5">
              <Controller
                control={control}
                name="baseUrl"
                render={({ field: { onChange, onBlur, value } }) => (
                  <FormControl isInvalid={Boolean(errors.baseUrl)} isDisabled={busy}>
                    <FormControlLabel>
                      <FormControlLabelText className="text-sm">Relay URL</FormControlLabelText>
                    </FormControlLabel>
                    <Input
                      className="h-12 bg-card"
                      isInvalid={Boolean(errors.baseUrl)}
                      isDisabled={busy}
                    >
                      <InputField
                        testID="pair-base-url"
                        accessibilityLabel="Relay URL"
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        placeholder="http://192.168.1.20:8787/c/…"
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="off"
                        keyboardType="url"
                        returnKeyType="done"
                        className="text-base"
                      />
                    </Input>
                    {errors.baseUrl?.message ? (
                      <FormControlError>
                        <FormControlErrorText>{errors.baseUrl.message}</FormControlErrorText>
                      </FormControlError>
                    ) : null}
                  </FormControl>
                )}
              />

              <Controller
                control={control}
                name="token"
                render={({ field: { onChange, onBlur, value } }) => (
                  <FormControl isInvalid={Boolean(errors.token)} isDisabled={busy}>
                    <FormControlLabel>
                      <FormControlLabelText className="text-sm">Pairing token</FormControlLabelText>
                    </FormControlLabel>
                    <Input
                      className="h-12 bg-card"
                      isInvalid={Boolean(errors.token)}
                      isDisabled={busy}
                    >
                      <InputField
                        testID="pair-token"
                        accessibilityLabel="Pairing token"
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        onSubmitEditing={() => void onSubmit()}
                        placeholder="Token from the pairing QR payload"
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="off"
                        secureTextEntry
                        returnKeyType="go"
                        className="text-base"
                      />
                    </Input>
                    {errors.token?.message ? (
                      <FormControlError>
                        <FormControlErrorText>{errors.token.message}</FormControlErrorText>
                      </FormControlError>
                    ) : null}
                  </FormControl>
                )}
              />
            </VStack>

            <Button
              testID="pair-submit"
              accessibilityLabel={busy ? 'Pairing device' : 'Pair device'}
              accessibilityState={{ busy, disabled: busy }}
              size="lg"
              className="min-h-12 data-[active=true]:scale-[0.99]"
              isDisabled={busy}
              onPress={() => void onSubmit()}
            >
              {busy ? <ButtonSpinner color={onPrimaryColor} /> : null}
              <ButtonText className="text-base font-semibold text-primary-foreground">
                {busy ? 'Pairing…' : 'Pair device'}
              </ButtonText>
            </Button>

            <Text size="xs" className="px-1 pb-2 leading-5 text-muted-foreground">
              The pairing payload is stored in the device secure store. Traffic is plaintext on
              your LAN in this MVP build.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  )
}
