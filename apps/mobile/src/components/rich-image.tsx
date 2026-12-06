import { useState } from 'react'
import { View } from 'react-native'
import { Image } from 'expo-image'
import { X } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Modal, ModalBackdrop, ModalContent } from '@/components/ui/modal'
import { Pressable } from '@/components/ui/pressable'
import { Text } from '@/components/ui/text'
import type { InlineImage } from '../workspace/types'
import { useChatTokens } from './chat-tokens'

/** Inline image with a tap-to-open full-screen viewer. */
export function RichImage({
  image,
  align = 'start',
}: {
  image: InlineImage
  align?: 'start' | 'end'
}) {
  const [open, setOpen] = useState(false)
  const insets = useSafeAreaInsets()
  const { foreground } = useChatTokens()
  const alt = image.alt?.trim() || 'Generated image'
  const uri = image.data.startsWith('data:')
    ? image.data
    : `data:${image.mimeType};base64,${image.data}`

  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={`Open image: ${alt}`}
        onPress={() => setOpen(true)}
        className={`mb-2 max-w-full overflow-hidden rounded-xl border border-border bg-muted ${
          align === 'end' ? 'self-end' : 'self-start'
        }`}
      >
        <Image source={{ uri }} style={{ width: 280, height: 190 }} contentFit="contain" />
      </Pressable>

      <Modal isOpen={open} onClose={() => setOpen(false)} size="full" useRNModal>
        <ModalBackdrop />
        <ModalContent className="h-full w-full max-w-full rounded-none border-0 bg-background p-0">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close image"
            onPress={() => setOpen(false)}
            className="absolute right-4 z-10 h-11 w-11 items-center justify-center rounded-full bg-muted"
            style={{ top: insets.top + 8 }}
          >
            <X size={22} color={foreground} />
          </Pressable>
          <View className="flex-1 items-center justify-center px-4 pb-6" style={{ paddingTop: insets.top + 56 }}>
            <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
          </View>
          <Text className="pb-4 text-center text-sm text-muted-foreground" style={{ paddingBottom: insets.bottom + 16 }}>
            {alt}
          </Text>
        </ModalContent>
      </Modal>
    </>
  )
}
