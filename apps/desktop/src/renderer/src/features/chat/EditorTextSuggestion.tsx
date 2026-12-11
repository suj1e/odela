import { Sparkles, Undo2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export function EditorTextSuggestion({
  suggestion,
  undo,
  onApply,
  onDismiss,
  onUndo
}: {
  suggestion: string | null
  undo: string | null
  onApply: () => void
  onDismiss: () => void
  onUndo: () => void
}): React.JSX.Element | null {
  const { t } = useTranslation()
  if (!suggestion && undo === null) return null

  if (suggestion) {
    return (
      <div className="chat-rail mb-1 rounded-xl border border-primary/25 bg-primary/5 p-3">
        <div className="flex items-start gap-2">
          <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium text-foreground">
              {t('chat.hostUi.editorSuggestion.title')}
            </p>
            <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">
              {t('chat.hostUi.editorSuggestion.description')}
            </p>
            <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/60 surface-control p-2 font-mono text-[11px] leading-4 text-foreground">
              {suggestion}
            </pre>
            <div className="mt-2 flex items-center justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
                {t('chat.hostUi.editorSuggestion.dismiss')}
              </Button>
              <Button type="button" size="sm" onClick={onApply}>
                {t('chat.hostUi.editorSuggestion.apply')}
              </Button>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('chat.hostUi.editorSuggestion.dismiss')}
            onClick={onDismiss}
          >
            <X />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="chat-rail mb-1 flex items-center gap-2 rounded-lg border border-border/60 surface-control px-3 py-1.5">
      <Sparkles className="size-3 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground">
        {t('chat.hostUi.editorSuggestion.applied')}
      </span>
      <Button type="button" variant="link" size="sm" className="h-6 px-1 text-[10px]" onClick={onUndo}>
        <Undo2 data-icon="inline-start" />
        {t('chat.hostUi.editorSuggestion.undo')}
      </Button>
    </div>
  )
}
