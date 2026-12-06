import { memo, useMemo } from 'react'
import { Linking, Platform } from 'react-native'
import { Image } from 'expo-image'
import Markdown from 'react-native-markdown-display'

import { useChatTokens } from './chat-tokens'

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' })

/** Assistant text is Markdown; links open in the system browser. */
export const MarkdownView = memo(({ text }: { text: string }) => {
  const { foreground, mutedForeground, primary, border, mutedSurface } = useChatTokens()

  const rules = useMemo(
    () => ({
      // react-native-markdown-display's default image rule spreads a key prop,
      // which React 19 rejects. Keep the renderer but own the image node.
      image: (node: { key?: string; attributes?: { src?: string; alt?: string } }) => (
        <Image
          key={node.key}
          source={{ uri: node.attributes?.src }}
          accessibilityLabel={node.attributes?.alt}
          contentFit="contain"
          style={{ width: '100%', height: 220, borderRadius: 12 }}
        />
      ),
    }),
    [],
  )

  const styles = useMemo(
    () => ({
      body: {
        color: foreground,
        fontSize: 15,
        lineHeight: 23,
      },
      paragraph: {
        marginTop: 0,
        marginBottom: 10,
      },
      heading1: { color: foreground, fontSize: 22, lineHeight: 28, fontWeight: '700' as const, marginTop: 12, marginBottom: 6 },
      heading2: { color: foreground, fontSize: 19, lineHeight: 25, fontWeight: '700' as const, marginTop: 12, marginBottom: 6 },
      heading3: { color: foreground, fontSize: 17, lineHeight: 23, fontWeight: '600' as const, marginTop: 10, marginBottom: 4 },
      strong: { fontWeight: '700' as const, color: foreground },
      em: { fontStyle: 'italic' as const },
      link: { color: primary },
      blockquote: {
        borderLeftWidth: 2,
        borderLeftColor: border,
        paddingLeft: 12,
        marginLeft: 0,
        color: mutedForeground,
      },
      code_inline: {
        fontFamily: mono,
        fontSize: 13,
        color: foreground,
        backgroundColor: mutedSurface,
        paddingHorizontal: 4,
        borderRadius: 4,
      },
      code_block: {
        fontFamily: mono,
        fontSize: 13,
        lineHeight: 19,
        color: foreground,
        backgroundColor: mutedSurface,
        borderWidth: 1,
        borderColor: border,
        padding: 12,
        borderRadius: 12,
      },
      fence: {
        fontFamily: mono,
        fontSize: 13,
        lineHeight: 19,
        color: foreground,
        backgroundColor: mutedSurface,
        borderWidth: 1,
        borderColor: border,
        padding: 12,
        borderRadius: 12,
      },
      bullet_list: { marginBottom: 10 },
      ordered_list: { marginBottom: 10 },
      list_item: { marginBottom: 4 },
      hr: { backgroundColor: border, height: 1, marginVertical: 12 },
      table: { borderColor: border },
      th: { color: foreground, fontWeight: '600' as const },
      td: { color: foreground },
    }),
    [foreground, mutedForeground, primary, border, mutedSurface],
  )

  return (
    <Markdown
      style={styles}
      rules={rules}
      onLinkPress={(url) => {
        void Linking.openURL(url).catch(() => undefined)
        return false
      }}
    >
      {text}
    </Markdown>
  )
})
