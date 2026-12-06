import { useState, type ReactNode } from 'react'
import { ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { useRouter } from 'expo-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, ArrowLeft, LogOut, RefreshCw, ShieldCheck, Wifi } from 'lucide-react-native'
import { useCSSVariable } from 'uniwind'

import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
} from '@/components/ui/alert-dialog'
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/components/ui/button'
import { Divider } from '@/components/ui/divider'
import { Heading } from '@/components/ui/heading'
import { HStack } from '@/components/ui/hstack'
import { Pressable } from '@/components/ui/pressable'
import { Text } from '@/components/ui/text'
import { VStack } from '@/components/ui/vstack'
import { useWorkspaceClient } from '@/hooks/use-workspace-client'
import { useChatStore } from '@/store/chat-store'
import { usePairStore } from '@/store/pair-store'
import { errorMessage } from '@/workspace/client'
import { maskBaseUrl } from '@/workspace/pair'

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <HStack className="items-start justify-between gap-6 py-3">
      <Text size="sm" className="text-muted-foreground">
        {label}
      </Text>
      <View className="flex-1 items-end">{children}</View>
    </HStack>
  )
}

export default function SettingsScreen() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const pair = usePairStore((state) => state.pair)
  const clear = usePairStore((state) => state.clear)
  const client = useWorkspaceClient()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)

  const [foregroundColor, mutedColor, destructiveColor, successColor] = useCSSVariable([
    '--color-foreground',
    '--color-muted-foreground',
    '--color-destructive',
    '--color-success',
  ]) as [
    string | undefined,
    string | undefined,
    string | undefined,
    string | undefined,
  ]

  const probe = useQuery({
    queryKey: ['settings', 'probe'],
    queryFn: () => client!.listSessions(),
    enabled: Boolean(client),
    retry: false,
  })

  const disconnect = async () => {
    setDisconnecting(true)
    try {
      await clear()
      useChatStore.getState().reset(null)
      queryClient.clear()
      setConfirmOpen(false)
      router.replace('/pair')
    } finally {
      setDisconnecting(false)
    }
  }

  const connected = probe.isSuccess
  const statusText = probe.isLoading ? 'Checking…' : connected ? 'Connected' : 'Unreachable'
  const statusDetail = probe.isLoading
    ? 'Contacting the desktop relay…'
    : connected
      ? 'Relay reachable on your local network.'
      : 'The desktop relay did not respond.'

  const deviceLabel =
    [Device.modelName || Device.deviceName, Device.osName, Device.osVersion]
      .filter(Boolean)
      .join(' · ') || 'Unknown'

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <HStack className="items-center justify-between px-3 py-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            onPress={() => router.back()}
            className="h-11 w-11 items-center justify-center rounded-full data-[active=true]:scale-[0.94] data-[active=true]:bg-muted"
          >
            <ArrowLeft size={20} color={foregroundColor} />
          </Pressable>
          <Heading size="md">Connection</Heading>
          <View className="h-11 w-11" />
        </HStack>

        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-6 px-5 pb-12 pt-2"
          showsVerticalScrollIndicator={false}
        >
          <View className="gap-4 rounded-2xl border border-border bg-card p-5">
            <HStack className="items-start justify-between gap-3">
              <VStack className="flex-1 gap-1.5">
                <Text size="xl" className="font-semibold text-card-foreground">
                  {pair?.name ?? 'Not paired'}
                </Text>
                <HStack className="items-center gap-2">
                  {connected ? (
                    <View className="h-2.5 w-2.5 rounded-full bg-success" />
                  ) : probe.isLoading ? (
                    <View className="h-2.5 w-2.5 rounded-full bg-muted-foreground" />
                  ) : (
                    <View className="h-2.5 w-2.5 rounded-full bg-destructive" />
                  )}
                  <Text size="xs" className="font-medium text-muted-foreground">
                    {statusText}
                  </Text>
                </HStack>
                <Text size="sm" className="leading-5 text-muted-foreground">
                  {statusDetail}
                </Text>
              </VStack>
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 rounded-full px-3 data-[active=true]:scale-[0.98]"
                isDisabled={probe.isFetching}
                accessibilityLabel="Check connection"
                onPress={() => void probe.refetch()}
              >
                {probe.isFetching ? (
                  <ButtonSpinner color={foregroundColor} />
                ) : (
                  <ButtonIcon as={RefreshCw} color={foregroundColor} width={14} height={14} />
                )}
                <ButtonText>{probe.isFetching ? 'Checking' : 'Check'}</ButtonText>
              </Button>
            </HStack>

            {probe.isError ? (
              <VStack
                accessibilityRole="alert"
                className="gap-1.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3"
              >
                <HStack className="items-start gap-2">
                  <AlertCircle size={15} color={destructiveColor} />
                  <Text size="xs" selectable className="flex-1 leading-4 text-destructive">
                    {errorMessage(probe.error)}
                  </Text>
                </HStack>
                <Text size="xs" className="leading-4 text-muted-foreground">
                  Check that odela desktop is running on the same network, then try again.
                </Text>
              </VStack>
            ) : null}

            <Divider />

            <VStack>
              <DetailRow label="Relay URL">
                <Text
                  size="xs"
                  selectable
                  numberOfLines={2}
                  className="text-right font-mono text-foreground"
                >
                  {pair ? maskBaseUrl(pair.baseUrl) : '—'}
                </Text>
              </DetailRow>
              <View className="h-px bg-border" />
              <DetailRow label="Pairing protocol">
                <Text size="xs" className="text-right font-mono text-foreground">
                  {pair?.protocolVersion ?? '—'}
                </Text>
              </DetailRow>
              <View className="h-px bg-border" />
              <DetailRow label="Token">
                <HStack className="items-center gap-1.5">
                  <ShieldCheck size={13} color={successColor} />
                  <Text size="sm" className="text-foreground">
                    Stored in secure store
                  </Text>
                </HStack>
              </DetailRow>
            </VStack>
          </View>

          <VStack className="gap-3">
            <Text size="xs" className="px-1 font-semibold uppercase tracking-wider text-muted-foreground">
              This device
            </Text>
            <View className="overflow-hidden rounded-2xl border border-border bg-card">
              <View className="px-4">
                <DetailRow label="App version">
                  <Text size="xs" selectable className="text-right font-mono text-foreground">
                    {Constants.expoConfig?.version ?? '0.1.0'}
                  </Text>
                </DetailRow>
              </View>
              <View className="h-px bg-border" />
              <View className="px-4">
                <DetailRow label="Device">
                  <Text size="sm" className="text-right text-foreground">
                    {deviceLabel}
                  </Text>
                </DetailRow>
              </View>
              <View className="h-px bg-border" />
              <View className="px-4">
                <DetailRow label="Transport">
                  <HStack className="items-center gap-1.5">
                    <Wifi size={13} color={mutedColor} />
                    <Text size="sm" className="text-foreground">
                      LAN plaintext (MVP)
                    </Text>
                  </HStack>
                </DetailRow>
              </View>
            </View>
          </VStack>

          <VStack className="gap-3 pt-1">
            <Button
              variant="outline"
              size="lg"
              className="min-h-12 data-[active=true]:scale-[0.99]"
              isDisabled={disconnecting}
              onPress={() => void disconnect()}
            >
              <ButtonText className="text-base">Pair a different desktop</ButtonText>
            </Button>

            <Button
              variant="outline"
              size="lg"
              className="min-h-12 border-destructive/40 data-[active=true]:scale-[0.99] data-[active=true]:bg-destructive/10"
              isDisabled={disconnecting}
              onPress={() => setConfirmOpen(true)}
            >
              <ButtonIcon as={LogOut} color={destructiveColor} width={16} height={16} />
              <ButtonText className="text-base font-semibold text-destructive">Disconnect</ButtonText>
            </Button>
          </VStack>

          <Text size="xs" className="px-1 pb-2 leading-5 text-muted-foreground">
            odela mobile is an MVP client. Relay and core are intentionally plaintext on the local
            network in this build; do not expose the relay port to the internet.
          </Text>
        </ScrollView>

        <AlertDialog isOpen={confirmOpen} onClose={() => setConfirmOpen(false)}>
          <AlertDialogBackdrop />
          <AlertDialogContent className="rounded-2xl bg-card">
            <AlertDialogHeader>
              <Heading size="md">Disconnect from desktop?</Heading>
            </AlertDialogHeader>
            <AlertDialogBody className="mt-3">
              <Text size="sm" selectable className="leading-5 text-muted-foreground">
                The pairing token will be removed from this device. You can pair again at any time.
              </Text>
            </AlertDialogBody>
            <AlertDialogFooter className="mt-6">
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 px-4 data-[active=true]:scale-[0.98]"
                isDisabled={disconnecting}
                onPress={() => setConfirmOpen(false)}
              >
                <ButtonText>Cancel</ButtonText>
              </Button>
              <Button
                variant="destructive"
                size="sm"
                className="min-h-11 px-4 data-[active=true]:scale-[0.98]"
                isDisabled={disconnecting}
                onPress={() => void disconnect()}
              >
                <ButtonText>{disconnecting ? 'Disconnecting…' : 'Disconnect'}</ButtonText>
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SafeAreaView>
    </View>
  )
}
