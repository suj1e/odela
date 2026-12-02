import { memo, useMemo } from 'react'
import { Linking, Platform } from 'react-native'
import Markdown from 'react-native-markdown-display'
import { useUnistyles } from 'react-native-unistyles'

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' })

/** Assistant text is Markdown; links open in the system browser. */
export const MarkdownView = memo(({ text }: { text: string }) => {
  const { theme } = useUnistyles()
  const styles = useMemo(
    () => ({
      body: {
        color: theme.colors.text,
        fontSize: theme.typography.body,
        lineHeight: 23,
      },
      paragraph: {
        marginTop: 0,
        marginBottom: theme.spacing.sm,
      },
      heading1: { color: theme.colors.text, fontSize: 22, fontWeight: '700' as const },
      heading2: { color: theme.colors.text, fontSize: 19, fontWeight: '700' as const },
      heading3: { color: theme.colors.text, fontSize: 17, fontWeight: '600' as const },
      strong: { fontWeight: '700' as const },
      em: { fontStyle: 'italic' as const },
      link: { color: theme.colors.brand },
      blockquote: {
        borderLeftWidth: 3,
        borderLeftColor: theme.colors.borderStrong,
        paddingLeft: theme.spacing.md,
        marginLeft: 0,
        color: theme.colors.textMuted,
      },
      code_inline: {
        fontFamily: mono,
        fontSize: 13,
        color: theme.colors.text,
        backgroundColor: theme.colors.codeBg,
        paddingHorizontal: 4,
        borderRadius: 4,
      },
      code_block: {
        fontFamily: mono,
        fontSize: 13,
        color: theme.colors.text,
        backgroundColor: theme.colors.codeBg,
        padding: theme.spacing.md,
        borderRadius: theme.radii.sm,
      },
      fence: {
        fontFamily: mono,
        fontSize: 13,
        color: theme.colors.text,
        backgroundColor: theme.colors.codeBg,
        padding: theme.spacing.md,
        borderRadius: theme.radii.sm,
      },
      bullet_list: { marginBottom: theme.spacing.sm },
      ordered_list: { marginBottom: theme.spacing.sm },
      list_item: { marginBottom: 4 },
      hr: { backgroundColor: theme.colors.borderSubtle, height: 1 },
      table: { borderColor: theme.colors.borderSubtle },
      th: { color: theme.colors.text, fontWeight: '600' as const },
      td: { color: theme.colors.text },
    }),
    [theme],
  )

  return (
    <Markdown
      style={styles}
      onLinkPress={(url) => {
        void Linking.openURL(url).catch(() => undefined)
        return false
      }}
    >
      {text}
    </Markdown>
  )
})
