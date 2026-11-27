import { Loader2 } from 'lucide-react'

export function WorkingRow({
  label,
  percent
}: {
  label: string
  percent: number
}): React.JSX.Element {
  return (
    <div className="shrink-0 px-5 pb-1">
      <div className="flex items-center gap-2 text-xs text-[#8a867c]">
        <span className="relative flex size-3.5 items-center justify-center">
          <span className="absolute inset-0 rounded-full border border-[#b9b4a8]" />
          <Loader2 className="size-2.5 animate-spin text-[#2f6b56]" />
        </span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="tabular-nums">{Math.round(percent)}%</span>
      </div>
      <div className="mt-1.5 h-0.5 overflow-hidden rounded-full bg-[#e6e2d7]">
        <div
          className="h-full rounded-full bg-[#2f6b56] transition-[width] duration-500"
          style={{ width: `${Math.max(3, Math.min(100, percent))}%` }}
        />
      </div>
    </div>
  )
}
