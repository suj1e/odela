import { useEffect, useMemo, useState } from 'react'
import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { AlertCircle, ArrowLeft, Check, ChevronRight, FolderOpen } from 'lucide-react-native'

import { FolderPicker } from '@/components/folder-picker'
import { ActionButton, IconButton } from '@/components/sessions/buttons'
import { ErrorNotice } from '@/components/sessions/error-notice'
import { useIconColor } from '@/components/sessions/icon-color'
import { projectName } from '@/components/sessions/paths'
import { Box } from '@/components/ui/box'
import { Divider } from '@/components/ui/divider'
import { HStack } from '@/components/ui/hstack'
import { Pressable } from '@/components/ui/pressable'
import { Text } from '@/components/ui/text'
import { VStack } from '@/components/ui/vstack'
import { useWorkspaceClient } from '@/hooks/use-workspace-client'
import { usePairStore } from '@/store/pair-store'
import { errorMessage } from '@/workspace/client'
import { connectionKey } from '@/workspace/pair'
import type { HarnessSummary } from '@/workspace/types'

interface AgentOptionProps {
  option: HarnessSummary
  active: boolean
  onSelect: (id: string) => void
}

function AgentOption({ option, active, onSelect }: AgentOptionProps) {
  const checkColor = useIconColor('text-primary-foreground')

  return (
    <Pressable
      testID={`new-session-${option.id}`}
      accessibilityRole="radio"
      accessibilityLabel={option.name}
      accessibilityState={{ selected: active, disabled: !option.installed }}
      disabled={!option.installed}
      onPress={() => onSelect(option.id)}
      className={`min-h-12 flex-row items-center gap-3 rounded-xl border px-3.5 py-2.5 ${
        active
          ? 'border-primary bg-primary/10'
          : 'border-border bg-background data-[active=true]:bg-muted'
      } data-[active=true]:opacity-80 ${option.installed ? '' : 'opacity-40'}`}
    >
      <VStack className="flex-1 gap-0.5">
        <Text className="text-[15px] font-semibold text-foreground">{option.name}</Text>
        <Text className="text-xs text-muted-foreground">
          {option.installed ? option.version ?? 'Installed' : 'Not installed'}
        </Text>
      </VStack>
      <Box
        className={`h-5 w-5 items-center justify-center rounded-full ${
          active ? 'bg-primary' : 'border border-border bg-background'
        }`}
      >
        {active ? <Check size={12} color={checkColor} /> : null}
      </Box>
    </Pressable>
  )
}

export default function NewSessionScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const pair = usePairStore((state) => state.pair)
  const client = useWorkspaceClient()
  const queryClient = useQueryClient()
  const key = pair ? connectionKey(pair) : 'none'

  const foreground = useIconColor('text-foreground')
  const muted = useIconColor('text-muted-foreground')
  const destructive = useIconColor('text-destructive')

  const [harness, setHarness] = useState('')
  const [cwd, setCwd] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sessions = useQuery({
    queryKey: ['sessions', key],
    queryFn: () => client!.listSessions(),
    enabled: Boolean(client),
    staleTime: 10_000,
  })

  const harnesses = useQuery({
    queryKey: ['harnesses', key],
    queryFn: () => client!.listHarnesses(),
    enabled: Boolean(client),
    staleTime: 30_000,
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

  const options = useMemo(() => harnesses.data?.harnesses ?? [], [harnesses.data])
  const installed = useMemo(() => options.filter((option) => option.installed), [options])

  useEffect(() => {
    const current = options.find((option) => option.id === harness)
    if (current?.installed) return
    setHarness(installed[0]?.id ?? '')
  }, [harness, installed, options])

  const target = cwd || recent[0] || ''

  const selectHarness = (id: string) => {
    setHarness(id)
    setError(null)
    void Haptics.selectionAsync().catch(() => undefined)
  }

  const selectCwd = (path: string) => {
    setCwd(path)
    setError(null)
    void Haptics.selectionAsync().catch(() => undefined)
  }

  async function create(): Promise<void> {
    if (!client || !harness || !target || busy) return
    setBusy(true)
    setError(null)
    try {
      const { session } = await client.openSession({ harnessId: harness, cwd: target })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined,
      )
      await queryClient.invalidateQueries({ queryKey: ['sessions'] })
      router.replace({ pathname: '/sessions/[id]', params: { id: session.id } })
    } catch (failure) {
      setError(errorMessage(failure))
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
        () => undefined,
      )
      setBusy(false)
    }
  }

  const header = (
    <HStack className="items-center gap-2 px-3 pb-2 pt-1.5">
      <IconButton label="Back" variant="ghost" onPress={() => router.back()}>
        <ArrowLeft size={20} color={foreground} />
      </IconButton>
      <Text className="flex-1 text-center text-[17px] font-semibold text-foreground">
        New session
      </Text>
      <Box className="h-11 w-11" />
    </HStack>
  )

  if (!pair) {
    return (
      <Box className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
        {header}
        <VStack className="flex-1 items-center justify-center gap-3 px-8">
          <Box className="h-12 w-12 items-center justify-center rounded-full bg-muted">
            <FolderOpen size={20} color={muted} />
          </Box>
          <Text className="text-[17px] font-semibold text-foreground">Pair a desktop first</Text>
          <Text className="text-center text-sm leading-5 text-muted-foreground">
            Sessions run on the desktop you pair with. Connect one to choose agents and folders.
          </Text>
          <ActionButton
            label="Pair a desktop"
            className="mt-1 px-5"
            onPress={() => router.push('/pair')}
          />
        </VStack>
      </Box>
    )
  }

  return (
    <Box className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      {header}

      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-4 pb-8 pt-2"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text className="text-sm leading-5 text-muted-foreground">
          Pick an agent and a workspace folder on {pair.name ?? 'your desktop'}.
        </Text>

        <Box className="overflow-hidden rounded-2xl border border-border bg-card">
          <VStack className="gap-3 p-4">
            <Text className="text-[13px] font-semibold text-foreground">Agent</Text>

            {harnesses.isLoading ? (
              <VStack className="gap-2">
                <Box className="h-14 rounded-xl bg-muted" />
                <Box className="h-14 rounded-xl bg-muted" />
              </VStack>
            ) : harnesses.isError ? (
              <ErrorNotice
                title="Could not load agents"
                message={errorMessage(harnesses.error)}
                icon={<AlertCircle size={15} color={destructive} />}
                onRetry={() => void harnesses.refetch()}
              />
            ) : options.length === 0 ? (
              <VStack className="gap-2">
                <Text className="text-sm leading-5 text-muted-foreground">
                  The desktop did not report any agents.
                </Text>
                <ActionButton
                  label="Check again"
                  variant="secondary"
                  className="self-start px-5"
                  onPress={() => void harnesses.refetch()}
                />
              </VStack>
            ) : (
              <VStack className="gap-2">
                {options.map((option) => (
                  <AgentOption
                    key={option.id}
                    option={option}
                    active={harness === option.id}
                    onSelect={selectHarness}
                  />
                ))}
                {installed.length === 0 ? (
                  <Text className="text-[11px] leading-4 text-muted-foreground">
                    Install an agent on the desktop to start a session.
                  </Text>
                ) : null}
              </VStack>
            )}
          </VStack>

          <Divider />

          <VStack className="gap-3 p-4">
            <Text className="text-[13px] font-semibold text-foreground">Workspace folder</Text>

            <Pressable
              testID="new-session-folder"
              accessibilityRole="button"
              accessibilityLabel="Choose folder"
              onPress={() => setPickerOpen(true)}
              className="min-h-14 flex-row items-center gap-3 rounded-xl border border-border bg-background px-3.5 py-3 data-[active=true]:bg-muted"
            >
              <FolderOpen size={18} color={muted} />
              <VStack className="flex-1 gap-0.5">
                <Text
                  className={`text-[15px] font-medium ${target ? 'text-foreground' : 'text-muted-foreground'}`}
                  numberOfLines={1}
                >
                  {target ? projectName(target) : 'Choose a folder on the desktop'}
                </Text>
                {target ? (
                  <Text className="font-mono text-[11px] text-muted-foreground" numberOfLines={1}>
                    {target}
                  </Text>
                ) : null}
              </VStack>
              <ChevronRight size={16} color={muted} />
            </Pressable>

            <Text className="text-[11px] leading-4 text-muted-foreground">
              Folders are listed from the paired desktop. You can create one while browsing.
            </Text>

            {recent.length ? (
              <VStack className="gap-2">
                <Text className="text-xs font-medium text-muted-foreground">Recent projects</Text>
                <HStack className="flex-wrap gap-2">
                  {recent.map((value) => {
                    const active = value === target
                    return (
                      <Pressable
                        key={value}
                        accessibilityRole="button"
                        accessibilityLabel={value}
                        accessibilityState={{ selected: active }}
                        hitSlop={8}
                        onPress={() => selectCwd(value)}
                        className={`max-w-full flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 data-[active=true]:opacity-70 ${
                          active
                            ? 'border-primary bg-primary/10'
                            : 'border-border bg-background'
                        }`}
                      >
                        <FolderOpen size={12} color={muted} />
                        <Text
                          className={`shrink text-xs ${active ? 'text-foreground' : 'text-muted-foreground'}`}
                          numberOfLines={1}
                        >
                          {projectName(value)}
                        </Text>
                      </Pressable>
                    )
                  })}
                </HStack>
              </VStack>
            ) : null}

            {error ? (
              <ErrorNotice
                title="Could not create the session"
                message={error}
                icon={<AlertCircle size={15} color={destructive} />}
              />
            ) : null}
          </VStack>
        </Box>
      </ScrollView>

      <Box
        className="gap-2 border-t border-border bg-background px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 12) }}
      >
        <ActionButton
          testID="new-session-submit"
          label="Create session"
          loading={busy}
          isDisabled={!harness || !target}
          onPress={() => void create()}
        />
        <Text className="text-center text-[11px] text-muted-foreground">
          {!harness
            ? installed.length
              ? 'Select an installed agent to continue'
              : 'Install an agent on the desktop to continue'
            : target
              ? `Runs in ${projectName(target)}`
              : 'Choose a folder to enable session creation'}
        </Text>
      </Box>

      <FolderPicker
        visible={pickerOpen}
        client={client}
        initialPath={target || undefined}
        onSelect={(path) => {
          setCwd(path)
          setError(null)
          setPickerOpen(false)
        }}
        onClose={() => setPickerOpen(false)}
      />
    </Box>
  )
}
