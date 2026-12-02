import { useState } from 'react'
import { Image, Modal, Pressable, Text, View } from 'react-native'
import { X } from 'lucide-react-native'
import { StyleSheet } from 'react-native-unistyles'

import type { InlineImage } from '../workspace/types'

const source = (image: InlineImage) =>
  image.data.startsWith('data:')
    ? { uri: image.data }
    : { uri: `data:${image.mimeType};base64,${image.data}` }

/** Inline image with a tap-to-open full-screen viewer. */
export function RichImage({ image }: { image: InlineImage }) {
  const [open, setOpen] = useState(false)
  const alt = image.alt?.trim() || 'Generated image'

  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={`Open image: ${alt}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.thumb, pressed && styles.pressed]}
      >
        <Image source={source(image)} style={styles.image} resizeMode="contain" />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭大图"
            onPress={() => setOpen(false)}
            style={styles.close}
          >
            <X size={24} color="#fff" />
          </Pressable>
          <Image source={source(image)} style={styles.full} resizeMode="contain" />
          <Text style={styles.caption}>{alt}</Text>
        </View>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create((theme) => ({
  thumb: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    overflow: 'hidden',
    marginBottom: theme.spacing.sm,
  },
  image: {
    width: 280,
    maxWidth: '100%',
    height: 190,
    backgroundColor: theme.colors.surface,
  },
  pressed: {
    opacity: 0.8,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  close: {
    position: 'absolute',
    top: 48,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  full: {
    width: '100%',
    height: '70%',
  },
  caption: {
    color: '#fff',
    fontSize: theme.typography.caption,
    textAlign: 'center',
    marginTop: theme.spacing.md,
  },
}))
