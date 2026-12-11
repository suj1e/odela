import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { useTheme } from 'next-themes'
import { EditorState, RangeSetBuilder } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view'

/**
 * Presentational highlighting only: git already produced the unified diff, so
 * every line is rendered verbatim and classified by its leading marker.
 */
function lineClass(text: string): string | null {
  if (text.startsWith('@@')) return 'text-muted-foreground'
  if (text.startsWith('+++') || text.startsWith('---')) return 'text-muted-foreground'
  if (text.startsWith('+')) return 'text-chart-2'
  if (text.startsWith('-')) return 'text-destructive'
  if (
    text.startsWith('diff --git') ||
    text.startsWith('index ') ||
    text.startsWith('new file mode') ||
    text.startsWith('deleted file mode') ||
    text.startsWith('old mode') ||
    text.startsWith('new mode') ||
    text.startsWith('similarity index') ||
    text.startsWith('rename from') ||
    text.startsWith('rename to') ||
    text.startsWith('Binary files')
  ) {
    return 'text-muted-foreground'
  }
  return null
}

function buildDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const doc = view.state.doc

  for (const range of view.visibleRanges) {
    let position = range.from
    while (position <= range.to) {
      const line = doc.lineAt(position)
      const className = lineClass(line.text)
      if (className) builder.add(line.from, line.from, Decoration.line({ class: className }))
      if (line.to >= range.to) break
      position = line.to + 1
    }
  }
  return builder.finish()
}

const diffHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildDecorations(view)
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildDecorations(update.view)
      }
    }
  },
  { decorations: (plugin) => plugin.decorations }
)

export function DiffView({ text, wrap = false }: { text: string; wrap?: boolean }): React.JSX.Element {
  const { resolvedTheme } = useTheme()
  const extensions = useMemo(
    () => [
      diffHighlighter,
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      ...(wrap ? [EditorView.lineWrapping] : [])
    ],
    [wrap]
  )

  return (
    <div className="min-h-0 flex-1 overflow-hidden surface-sunken [&>div]:h-full [&_.cm-content]:font-mono [&_.cm-content]:text-[12px] [&_.cm-editor]:h-full [&_.cm-editor]:!bg-transparent [&_.cm-gutters]:border-0 [&_.cm-gutters]:!bg-transparent [&_.cm-scroller]:overflow-auto">
      <CodeMirror
        value={text}
        height="100%"
        theme={resolvedTheme === 'light' ? 'light' : 'dark'}
        editable={false}
        extensions={extensions}
        basicSetup={{
          lineNumbers: true,
          foldGutter: false,
          highlightActiveLine: false,
          highlightActiveLineGutter: false
        }}
      />
    </div>
  )
}
