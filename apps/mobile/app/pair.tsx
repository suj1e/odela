import { useRef, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { LinearGradient } from 'expo-linear-gradient'
import { useRouter } from 'expo-router'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link2, QrCode, ScanLine } from 'lucide-react-native'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { usePairStore } from '../src/store/pair-store'
import { buildManualPair, parsePairJson, type PairPayload } from '../src/workspace/pair'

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
  const { theme } = useUnistyles()
  const save = usePairStore((state) => state.save)
  const [permission, requestPermission] = useCameraPermissions()
  const [scanPaused, setScanPaused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const scanLock = useRef(false)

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

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <LinearGradient
              colors={[theme.colors.brandSoft, 'transparent']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.badge}
            >
              <QrCode size={28} color={theme.colors.brand} />
            </LinearGradient>
            <Text style={styles.title}>Pair with odela</Text>
            <Text style={styles.subtitle}>
              Scan the QR code from the desktop app, or enter the relay URL and token by hand.
            </Text>
          </View>

          <View style={styles.scannerCard}>
            {!permission ? (
              <View style={styles.scannerFallback}>
                <ActivityIndicator color={theme.colors.brand} />
              </View>
            ) : permission.granted ? (
              <>
                <CameraView
                  style={styles.scanner}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={
                    scanPaused ? undefined : ({ data }) => handleScanned(data)
                  }
                />
                <View pointerEvents="none" style={styles.frame}>
                  <View style={[styles.corner, styles.cornerTopLeft]} />
                  <View style={[styles.corner, styles.cornerTopRight]} />
                  <View style={[styles.corner, styles.cornerBottomLeft]} />
                  <View style={[styles.corner, styles.cornerBottomRight]} />
                </View>
                {scanPaused ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      scanLock.current = false
                      setScanPaused(false)
                      setError(null)
                    }}
                    style={styles.rescan}
                  >
                    <ScanLine size={16} color={theme.colors.text} />
                    <Text style={styles.rescanText}>Scan again</Text>
                  </Pressable>
                ) : null}
              </>
            ) : (
              <View style={styles.scannerFallback}>
                <Text style={styles.permissionTitle}>Camera access needed</Text>
                <Text style={styles.permissionText}>
                  odela uses the camera only to read the pairing QR code.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (permission.canAskAgain) {
                      void requestPermission()
                    } else {
                      void Linking.openSettings()
                    }
                  }}
                  style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryText}>
                    {permission.canAskAgain ? 'Allow camera' : 'Open system settings'}
                  </Text>
                </Pressable>
                {!permission.canAskAgain ? (
                  <Text style={styles.permissionText}>
                    Camera permission was denied. Enable it in Android settings, then return here.
                  </Text>
                ) : null}
              </View>
            )}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.dividerRow}>
            <View style={styles.divider} />
            <Text style={styles.dividerText}>or enter manually</Text>
            <View style={styles.divider} />
          </View>

          <Controller
            control={control}
            name="baseUrl"
            render={({ field: { onChange, onBlur, value } }) => (
              <View style={styles.field}>
                <Text style={styles.label}>Relay URL</Text>
                <TextInput
                  testID="pair-base-url"
                  accessibilityLabel="Relay URL"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="http://192.168.1.20:8787/c/…"
                  placeholderTextColor={theme.colors.textFaint}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={styles.input}
                />
                {errors.baseUrl ? <Text style={styles.fieldError}>{errors.baseUrl.message}</Text> : null}
              </View>
            )}
          />

          <Controller
            control={control}
            name="token"
            render={({ field: { onChange, onBlur, value } }) => (
              <View style={styles.field}>
                <Text style={styles.label}>Pairing token</Text>
                <TextInput
                  testID="pair-token"
                  accessibilityLabel="Pairing token"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Token from the pairing QR payload"
                  placeholderTextColor={theme.colors.textFaint}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  style={styles.input}
                />
                {errors.token ? <Text style={styles.fieldError}>{errors.token.message}</Text> : null}
              </View>
            )}
          />

          <Pressable
            testID="pair-submit"
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void onSubmit()}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed, busy && styles.disabled]}
          >
            <Text style={styles.primaryText}>{busy ? 'Pairing…' : 'Pair device'}</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void pastePairingJson()}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Link2 size={16} color={theme.colors.text} />
            <Text style={styles.secondaryText}>Paste pairing JSON</Text>
          </Pressable>

          <Text style={styles.note}>
            The pairing payload stays in the device secure store. Traffic is plaintext on your LAN
            for this MVP build.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const CORNER = 22

const styles = StyleSheet.create((theme) => ({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.canvas,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: theme.spacing.xl,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.lg,
  },
  header: {
    paddingTop: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  badge: {
    width: 56,
    height: 56,
    borderRadius: theme.radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.typography.title,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.body,
    lineHeight: 22,
  },
  scannerCard: {
    height: 280,
    borderRadius: theme.radii.lg,
    overflow: 'hidden',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  scanner: {
    flex: 1,
  },
  scannerFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
    padding: theme.spacing.xl,
  },
  permissionTitle: {
    color: theme.colors.text,
    fontSize: theme.typography.heading,
    fontWeight: '600',
  },
  permissionText: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.label,
    textAlign: 'center',
    lineHeight: 19,
  },
  frame: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: theme.colors.brand,
    opacity: 0.9,
  },
  cornerTopLeft: {
    top: 40,
    left: '22%',
    borderTopWidth: 3,
    borderLeftWidth: 3,
  },
  cornerTopRight: {
    top: 40,
    right: '22%',
    borderTopWidth: 3,
    borderRightWidth: 3,
  },
  cornerBottomLeft: {
    bottom: 40,
    left: '22%',
    borderBottomWidth: 3,
    borderLeftWidth: 3,
  },
  cornerBottomRight: {
    bottom: 40,
    right: '22%',
    borderBottomWidth: 3,
    borderRightWidth: 3,
  },
  rescan: {
    position: 'absolute',
    bottom: theme.spacing.md,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.pill,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  rescanText: {
    color: theme.colors.text,
    fontSize: theme.typography.label,
    fontWeight: '600',
  },
  error: {
    color: theme.colors.danger,
    fontSize: theme.typography.label,
    lineHeight: 19,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: theme.colors.borderSubtle,
  },
  dividerText: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
  },
  field: {
    gap: 6,
  },
  label: {
    color: theme.colors.text,
    fontSize: theme.typography.label,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    fontSize: theme.typography.body,
  },
  fieldError: {
    color: theme.colors.danger,
    fontSize: theme.typography.caption,
  },
  primary: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    backgroundColor: theme.colors.brand,
    borderRadius: theme.radii.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
  primaryText: {
    color: theme.colors.onBrand,
    fontSize: theme.typography.body,
    fontWeight: '700',
  },
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
  },
  secondaryText: {
    color: theme.colors.text,
    fontSize: theme.typography.body,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.75,
  },
  note: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    lineHeight: 17,
  },
}))
