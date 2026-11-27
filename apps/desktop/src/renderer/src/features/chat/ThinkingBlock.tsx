import { useState } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'

export function ThinkingBlock({ text }: { text: string }): React.JSX.Element {
  const [open, setOpen] = useState(false)

  return (
    <div className="mb-2 rounded-xl border border-[#e4e0d5] bg-[#f4f2ea] px-3 py-2 text-xs text-[#8a867c]">
      <button
        type="button"
        className="flex w-full items-center gap-1.5 text-left"
        onClick={() => setOpen((value) => !value)}
      >
        <Sparkles className="size-3.5 shrink-0" />
        <span className="font-medium">Thinking</span>
        <span className="text-[10px] opacity-70">{text.length} chars</span>
        <ChevronRight
          className={`ml-auto size-3.5 transition-transform ${open ? 'rotate-90' : ''}`}
        />
      </button>
      {open ? (
        <pre className="mt-2 max-h-48 overflow-auto border-t border-[#e4e0d5] pt-2 font-sans whitespace-pre-wrap text-[11px] leading-relaxed">
          {text}
        </pre>
      ) : null}
    </div>
  )
}
