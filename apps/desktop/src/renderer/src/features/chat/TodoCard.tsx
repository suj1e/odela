import { Square } from 'lucide-react'

export function TodoCard({ phases }: { phases: string[] }): React.JSX.Element | null {
  if (phases.length === 0) return null

  return (
    <div className="my-2 rounded-xl border border-[#e1ddd2] bg-[#fbfaf6]">
      <div className="flex items-center justify-between border-b border-[#e8e4d9] px-3 py-2 text-xs">
        <span className="font-mono text-[11px] text-[#7f7a70]">todos</span>
        <span className="text-[10px] text-[#aaa69b]">{phases.length}</span>
      </div>
      <div className="grid gap-1 p-2">
        {phases.map((phase) => (
          <div key={phase} className="flex items-center gap-2 px-1 py-0.5 text-xs text-[#6d685e]">
            <Square className="size-3 shrink-0 text-[#aaa69b]" />
            <span className="truncate">{phase}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
