import { useEffect, useState } from 'react'
import { FlashList } from '@shopify/flash-list'
import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'
import { ChevronRight, Folder, FolderPlus, FolderUp, X } from 'lucide-react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import { withUniwind } from 'uniwind'

import { ActionButton, IconButton } from '@/components/sessions/buttons'
import { ErrorNotice } from '@/components/sessions/error-notice'
import { useIconColor } from '@/components/sessions/icon-color'
import { Box } from '@/components/ui/box'
import { HStack } from '@/components/ui/hstack'
import { Input, InputField } from '@/components/ui/input'
import {
  Modal,
  ModalBackdrop,
  ModalContent,
} from '@/components/ui/modal'
import { Pressable } from '@/components/ui/pressable'
import { Spinner } from '@/components/ui/spinner'
import { Text } from '@/components/ui/text'
import { VStack } from '@/components/ui/vstack'
import type { WorkspaceClient } from '@/workspace/client'
import { errorMessage } from '@/workspace/client'
import type { DirectoryEntry, DirectoryListResult } from '@/workspace/types'

const KeyboardAvoider = withUniwind(KeyboardAvoidingView)

interface FolderPickerProps {
  visible: boolean
  client: WorkspaceClient | null
  initialPath?: string
  onSelect: (path: string) => void
  onClose: () => void
}

export function FolderPicker({
  visible,
  client,
  initialPath,
  onSelect,
  onClose,
}: FolderPickerProps): React.JSX.Element {
  const muted = useIconColor('text-muted-foreground')
  const foreground = useIconColor('text-foreground')
  const brand = useIconColor('text-primary')

  const [listing, setListing] = useState<DirectoryListResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [createBusy, setCreateBusy] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  async function load(path?: string): Promise<void> {
    if (!client) return
    setLoading(true)
    setError(null)
    setCreating(false)
    setName('')
    setCreateError(null)
    try {
      setListing(await client.listDirectories(path))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!visible) return
    setListing(null)
    setError(null)
    setCreating(false)
    setName('')
    setCreateError(null)
    void load(initialPath || undefined)
  }, [client, initialPath, visible])

  async function create(): Promise<void> {
    if (!client || !listing?.path || !name.trim() || createBusy) return
    setCreateBusy(true)
    setCreateError(null)
    try {
      const created = await client.createDirectory(listing.path, name.trim())
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined,
      )
      await load(created.path)
    } catch (failure) {
      setCreateError(errorMessage(failure))
    } finally {
      setCreateBusy(false)
    }
  }

  const path = listing?.path ?? null

  return (
    <Modal isOpen={visible} onClose={onClose} size="lg">
      <ModalBackdrop />
      <ModalContent className="h-[82%] max-h-[720px] w-[94%] max-w-[560px] overflow-hidden rounded-2xl border-border bg-background p-0">
        <KeyboardAvoider
          className="flex-1"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <VStack className="flex-1">
            <HStack className="items-center gap-1 border-b border-border px-2 py-1.5">
              <IconButton label="Close folder picker" variant="ghost" onPress={onClose}>
                <X size={20} color={foreground} />
              </IconButton>
              <Text className="flex-1 text-center text-[17px] font-semibold text-foreground">
                Choose folder
              </Text>
              <IconButton
                testID="folder-picker-parent"
                label="Parent folder"
                variant="ghost"
                isDisabled={!listing?.parent || loading}
                onPress={() => void load(listing?.parent ?? undefined)}
              >
                <FolderUp size={20} color={foreground} />
              </IconButton>
            </HStack>

            <Box className="bg-muted/60 px-4 py-2">
              <Text
                selectable
                numberOfLines={2}
                className="text-center font-mono text-[11px] leading-4 text-muted-foreground"
              >
                {path ?? 'Loading desktop folders…'}
              </Text>
            </Box>

            <Box className="flex-1">
              {loading ? (
                <VStack className="flex-1 items-center justify-center gap-2">
                  <Spinner color={brand} />
                  <Text className="text-xs text-muted-foreground">Loading folders…</Text>
                </VStack>
              ) : error ? (
                <Box className="gap-3 p-4">
                  <ErrorNotice
                    title="Could not load folders"
                    message={error}
                    onRetry={() => void load(path ?? undefined)}
                  />
                  {path ? (
                    <ActionButton
                      label="Start from home"
                      variant="secondary"
                      onPress={() => void load()}
                    />
                  ) : null}
                </Box>
              ) : (
                <FlashList
                  data={listing?.entries ?? []}
                  keyExtractor={(entry: DirectoryEntry) => entry.path}
                  ItemSeparatorComponent={() => <Box className="h-0.5" />}
                  style={{ flex: 1 }}
                  contentContainerStyle={{ padding: 8, paddingBottom: 16 }}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  renderItem={({ item }: { item: DirectoryEntry }) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${item.name}`}
                      onPress={() => void load(item.path)}
                      className="min-h-12 flex-row items-center gap-3 rounded-xl px-3 data-[active=true]:bg-muted"
                    >
                      <Folder size={17} color={muted} />
                      <Text className="flex-1 text-[15px] text-foreground" numberOfLines={1}>
                        {item.name}
                      </Text>
                      <ChevronRight size={16} color={muted} />
                    </Pressable>
                  )}
                  ListEmptyComponent={
                    <VStack className="items-center gap-1 px-6 py-12">
                      <Text className="text-sm font-medium text-foreground">
                        No subfolders
                      </Text>
                      <Text className="text-center text-xs leading-4 text-muted-foreground">
                        Create one below, or use this folder.
                      </Text>
                    </VStack>
                  }
                />
              )}
            </Box>

            <Box className="gap-2 border-t border-border bg-background p-3">
              {creating ? (
                <>
                  <Input className="min-h-11 rounded-xl border-border bg-card">
                    <InputField
                      testID="folder-picker-new-name"
                      value={name}
                      onChangeText={(value) => {
                        setName(value)
                        if (createError) setCreateError(null)
                      }}
                      placeholder="New folder name"
                      accessibilityLabel="New folder name"
                      autoFocus
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={255}
                      returnKeyType="done"
                      onSubmitEditing={() => void create()}
                      className="text-[15px]"
                    />
                  </Input>
                  <HStack className="items-center gap-2">
                    <ActionButton
                      label="Cancel"
                      variant="secondary"
                      isDisabled={createBusy}
                      className="flex-1"
                      onPress={() => {
                        setCreating(false)
                        setName('')
                        setCreateError(null)
                      }}
                    />
                    <ActionButton
                      testID="folder-picker-new-submit"
                      label="Create"
                      loading={createBusy}
                      isDisabled={!name.trim()}
                      className="flex-1"
                      onPress={() => void create()}
                    />
                  </HStack>
                  {createError ? (
                    <Text selectable className="text-center text-xs text-destructive">
                      {createError}
                    </Text>
                  ) : null}
                </>
              ) : (
                <>
                  <ActionButton
                    testID="folder-picker-new"
                    label="New folder"
                    variant="secondary"
                    icon={<FolderPlus size={16} color={foreground} />}
                    isDisabled={!path || loading}
                    onPress={() => setCreating(true)}
                  />
                  <ActionButton
                    testID="folder-picker-use"
                    label="Use this folder"
                    isDisabled={!path || loading}
                    onPress={() => {
                      if (!path) return
                      void Haptics.selectionAsync().catch(() => undefined)
                      onSelect(path)
                    }}
                  />
                </>
              )}
            </Box>
          </VStack>
        </KeyboardAvoider>
      </ModalContent>
    </Modal>
  )
}
