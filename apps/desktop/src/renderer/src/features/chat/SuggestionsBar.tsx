import { Button } from '@/components/ui/button'

type Suggestion = { text: string; label?: string }

export function SuggestionsBar({
  suggestions,
  onPick
}: {
  suggestions: Suggestion[]
  onPick: (text: string) => void
}): React.JSX.Element | null {
  if (suggestions.length === 0) return null

  return (
    <div className="mb-2 flex gap-2 overflow-x-auto overscroll-x-contain scroll-fade-x scrollbar-none">
      {suggestions.map((suggestion) => (
        <Button
          key={`${suggestion.label ?? ''}-${suggestion.text}`}
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => onPick(suggestion.text)}
        >
          {suggestion.text}
        </Button>
      ))}
    </div>
  )
}
