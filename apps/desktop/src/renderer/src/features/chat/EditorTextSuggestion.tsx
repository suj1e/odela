import { useEffect, useState } from 'react'
import { Sparkles, Undo2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger
} from '@/components/ui/popover'

const FOCUS_CLASS = 'focus-visible:ring-0'

function firstLine(text: string): string {
  const line = text.trim().split(/\r?\n/, 1)[0] ?? ''
  return line.length > 96 ? `${line.slice(0, 96).trimEnd()}…` : line
}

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
  const [previewOpen, setPreviewOpen] = useState(false)

  useEffect(() => {
    if (!suggestion) setPreviewOpen(false)
  }, [suggestion])

  if (!suggestion && undo === null) return null

  if (suggestion) {
    const preview = firstLine(suggestion)
    const apply = (): void => {
      setPreviewOpen(false)
      onApply()
    }
    return (
      <div className="chat-rail mb-1 flex items-center gap-2 rounded-lg border border-[color-mix(in_oklab,var(--brand-1)_20%,transparent)] bg-[color-mix(in_oklab,var(--brand-1)_5%,transparent)] px-2.5 py-1.5">
        <Sparkles className="size-3.5 shrink-0 text-[var(--brand-1)]" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[10.5px] leading-4 text-foreground">
            <span className="font-medium">{t('chat.hostUi.editorSuggestion.title')}</span>
            {preview ? (
              <>
                <span className="mx-1 text-muted-foreground">·</span>
                <span className="text-muted-foreground">{preview}</span>
              </>
            ) : null}
          </p>
        </div>
        <Popover open={previewOpen} onOpenChange={setPreviewOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className={`shrink-0 text-muted-foreground ${FOCUS_CLASS}`}
            >
              {t('chat.hostUi.editorSuggestion.preview')}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="end"
            sideOffset={8}
            className="w-[min(34rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0"
          >
            <div className="flex flex-col gap-0.5 border-b border-border/60 px-3 py-2">
              <PopoverTitle className="text-xs">
                {t('chat.hostUi.editorSuggestion.title')}
              </PopoverTitle>
              <PopoverDescription className="text-[10px] leading-4">
                {t('chat.hostUi.editorSuggestion.description')}
              </PopoverDescription>
            </div>
            <pre className="max-h-64 overflow-auto px-3 py-2 font-mono text-[11px] leading-4 whitespace-pre-wrap break-words">
              {suggestion}
            </pre>
            <div className="flex justify-end gap-1.5 border-t border-border/60 p-2">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className={FOCUS_CLASS}
                onClick={() => {
                  setPreviewOpen(false)
                  onDismiss()
                }}
              >
                {t('chat.hostUi.editorSuggestion.dismiss')}
              </Button>
              <Button type="button" size="xs" className={FOCUS_CLASS} onClick={apply}>
                {t('chat.hostUi.editorSuggestion.apply')}
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        <Button
          type="button"
          size="xs"
          className={`shrink-0 ${FOCUS_CLASS}`}
          onClick={apply}
        >
          {t('chat.hostUi.editorSuggestion.apply')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={`shrink-0 text-muted-foreground ${FOCUS_CLASS}`}
          aria-label={t('chat.hostUi.editorSuggestion.dismiss')}
          title={t('chat.hostUi.editorSuggestion.dismiss')}
          onClick={onDismiss}
        >
          <X />
        </Button>
      </div>
    )
  }

  return (
    <div className="chat-rail mb-1 flex items-center gap-2 rounded-lg border border-border/60 surface-control px-3 py-1.5">
      <Sparkles className="size-3 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground">
        {t('chat.hostUi.editorSuggestion.applied')}
      </span>
      <Button
        type="button"
        variant="link"
        size="xs"
        className={`h-6 px-1 text-[10px] ${FOCUS_CLASS}`}
        onClick={onUndo}
      >
        <Undo2 data-icon="inline-start" />
        {t('chat.hostUi.editorSuggestion.undo')}
      </Button>
    </div>
  )
}
