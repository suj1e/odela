import { EditorTextSuggestion } from './EditorTextSuggestion'
import { HostUiBlocks } from './HostUiBlocks'
import type { HostUiController } from './useHostUi'

export function HostUiComposer({ controller }: { controller: HostUiController }): React.JSX.Element {
  return (
    <>
      <HostUiBlocks state={controller} placement="aboveEditor" />
      <EditorTextSuggestion
        suggestion={controller.editorSuggestion}
        undo={controller.editorUndo}
        onApply={controller.applyEditorSuggestion}
        onDismiss={controller.dismissEditorSuggestion}
        onUndo={controller.undoEditorSuggestion}
      />
    </>
  )
}
