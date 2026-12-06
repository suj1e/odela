import { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, FolderOpen } from 'lucide-react-native'
import { useUnistyles } from 'react-native-unistyles'

import { useWorkspaceClient } from '../../src/hooks/use-workspace-client'
import { usePairStore } from '../../src/store/pair-store'
import { errorMessage } from '../../src/workspace/client'
import { styles } from '../../src/workspace/new-session-styles'
import { connectionKey } from '../../src/workspace/pair'

type Harness = 'omp' | 'pi'

export default function NewSessionScreen() {
  const router = useRouter()
  const { theme } = useUnistyles()
  const pair = usePairStore((state) => state.pair)
  const client = useWorkspaceClient()
  const queryClient = useQueryClient()
  const [harness, setHarness] = useState<Harness>('omp')
  const [cwd, setCwd] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sessions = useQuery({
    queryKey: ['sessions', pair ? connectionKey(pair) : 'none'],
    queryFn: () => client!.listSessions(),
    enabled: Boolean(client),
    staleTime: 10_000,
  })

  const recent = useMemo(() => {
    const seen = new Set<string>()
    const values: string[] = []
    for (const session of sessions.data?.sessions ?? []) {
      if (!session.cwd || seen.has(session.cwd)) continue
      seen.add(session.cwd)
      values.push(session.cwd)
      if (values.length >= 5) break
    }
    return values
  }, [sessions.data])

  const target = cwd.trim() || recent[0] || ''

  async function create(): Promise<void> {
    if (!client || !target || busy) return
    setBusy(true)
    setError(null)
    try {
      const { session } = await client.openSession({ harnessId: harness, cwd: target })
      await queryClient.invalidateQueries({ queryKey: ['sessions'] })
      router.replace({ pathname: '/sessions/[id]', params: { id: session.id } })
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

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
        <Text style={styles.title}>New session</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          The session runs on the paired desktop. Choose an agent and an absolute folder on that
          machine.
        </Text>

        <View style={styles.card}>
          <Text style={styles.label}>Agent</Text>
          <View style={styles.harnessRow}>
            {(['omp', 'pi'] as const).map((value) => {
              const active = harness === value
              return (
                <Pressable
                  key={value}
                  testID={`new-session-${value}`}
                  accessibilityRole="button"
                  accessibilityLabel={value === 'omp' ? 'OMP' : 'Pi'}
                  onPress={() => setHarness(value)}
                  style={({ pressed }) => [
                    styles.harnessButton,
                    active && styles.harnessButtonActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.harnessText, active && styles.harnessTextActive]}>
                    {value === 'omp' ? 'OMP' : 'Pi'}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          <Text style={styles.label}>Workspace folder</Text>
          <TextInput
            testID="new-session-cwd"
            accessibilityLabel="Workspace folder"
            value={cwd}
            onChangeText={setCwd}
            placeholder={recent[0] ?? '/absolute/path/on/desktop'}
            placeholderTextColor={theme.colors.textFaint}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
          <Text style={styles.hint}>
            {recent.length
              ? 'Leave empty to reuse the most recent project.'
              : 'Enter an absolute path that exists on the desktop.'}
          </Text>

          {recent.length ? (
            <>
              <Text style={styles.recentLabel}>Recent projects</Text>
              <View style={styles.chipRow}>
                {recent.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    onPress={() => setCwd(value)}
                    style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                  >
                    <FolderOpen size={13} color={theme.colors.textFaint} />
                    <Text style={styles.chipText} numberOfLines={1}>
                      {value}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            testID="new-session-submit"
            accessibilityRole="button"
            disabled={busy || !target}
            onPress={() => void create()}
            style={({ pressed }) => [
              styles.primary,
              (busy || !target) && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {busy ? <ActivityIndicator color={theme.colors.onBrand} /> : null}
            <Text style={styles.primaryText}>{busy ? 'Creating…' : 'Create session'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}
