import { Alert, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { useRouter } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, LogOut, RefreshCw, ShieldCheck, Wifi } from 'lucide-react-native'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

import { useWorkspaceClient } from '../src/hooks/use-workspace-client'
import { useChatStore } from '../src/store/chat-store'
import { usePairStore } from '../src/store/pair-store'
import { errorMessage } from '../src/workspace/client'
import { maskBaseUrl } from '../src/workspace/pair'

export default function SettingsScreen() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { theme } = useUnistyles()
  const pair = usePairStore((state) => state.pair)
  const clear = usePairStore((state) => state.clear)
  const client = useWorkspaceClient()

  const probe = useQuery({
    queryKey: ['settings', 'probe'],
    queryFn: () => client!.listSessions(),
    enabled: Boolean(client),
    retry: false,
  })

  const disconnect = async () => {
    await clear()
    useChatStore.getState().reset(null)
    queryClient.clear()
    router.replace('/pair')
  }

  const confirmDisconnect = () => {
    Alert.alert('Disconnect from desktop?', 'The pairing token will be removed from this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: () => void disconnect() },
    ])
  }

  const connected = probe.isSuccess
  const statusText = probe.isLoading ? 'Checking…' : connected ? 'Connected' : 'Unreachable'
  const statusColor = connected
    ? theme.colors.success
    : probe.isLoading
      ? theme.colors.textFaint
      : theme.colors.danger

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <ArrowLeft size={20} color={theme.colors.text} />
        </Pressable>
        <Text style={styles.title}>Connection</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={styles.statusText}>{statusText}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Check connection"
              onPress={() => void probe.refetch()}
              style={({ pressed }) => [styles.refresh, pressed && styles.pressed]}
            >
              <RefreshCw size={14} color={theme.colors.text} />
              <Text style={styles.refreshText}>Check</Text>
            </Pressable>
          </View>
          {probe.isError ? <Text style={styles.error}>{errorMessage(probe.error)}</Text> : null}
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Desktop</Text>
            <Text style={styles.rowValue}>{pair?.name ?? '—'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Relay URL</Text>
            <Text style={styles.rowValueMono} numberOfLines={2}>
              {pair ? maskBaseUrl(pair.baseUrl) : '—'}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Pairing protocol</Text>
            <Text style={styles.rowValueMono}>{pair?.protocolVersion ?? '—'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Token</Text>
            <View style={styles.tokenRow}>
              <ShieldCheck size={13} color={theme.colors.success} />
              <Text style={styles.rowValue}>Stored in secure store</Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>App version</Text>
            <Text style={styles.rowValueMono}>{Constants.expoConfig?.version ?? '0.1.0'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Device</Text>
            <Text style={styles.rowValue}>
              {[Device.modelName || Device.deviceName, Device.osName, Device.osVersion]
                .filter(Boolean)
                .join(' · ') || 'Unknown'}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Transport</Text>
            <View style={styles.tokenRow}>
              <Wifi size={13} color={theme.colors.textFaint} />
              <Text style={styles.rowValue}>LAN plaintext (MVP)</Text>
            </View>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void clear().then(() => {
              useChatStore.getState().reset(null)
              queryClient.clear()
              router.replace('/pair')
            })
          }}
          style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryText}>Pair a different desktop</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={confirmDisconnect}
          style={({ pressed }) => [styles.danger, pressed && styles.pressed]}
        >
          <LogOut size={16} color={theme.colors.danger} />
          <Text style={styles.dangerText}>Disconnect</Text>
        </Pressable>

        <Text style={styles.note}>
          odela mobile is an MVP client. Relay and core are intentionally plaintext on the local
          network in this build; do not expose the relay port to the internet.
        </Text>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create((theme) => ({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.typography.heading,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.lg,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  statusText: {
    flex: 1,
    color: theme.colors.text,
    fontSize: theme.typography.body,
    fontWeight: '600',
  },
  refresh: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radii.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 5,
  },
  refreshText: {
    color: theme.colors.text,
    fontSize: theme.typography.caption,
    fontWeight: '600',
  },
  error: {
    color: theme.colors.danger,
    fontSize: theme.typography.caption,
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.borderSubtle,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: theme.spacing.lg,
  },
  rowLabel: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.label,
  },
  rowValue: {
    flexShrink: 1,
    color: theme.colors.text,
    fontSize: theme.typography.label,
    textAlign: 'right',
  },
  rowValueMono: {
    flexShrink: 1,
    color: theme.colors.text,
    fontSize: theme.typography.caption,
    fontFamily: 'monospace',
    textAlign: 'right',
  },
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  secondary: {
    alignItems: 'center',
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
  danger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.dangerSoft,
    paddingVertical: theme.spacing.md,
  },
  dangerText: {
    color: theme.colors.danger,
    fontSize: theme.typography.body,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.72,
  },
  note: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    lineHeight: 17,
  },
}))
