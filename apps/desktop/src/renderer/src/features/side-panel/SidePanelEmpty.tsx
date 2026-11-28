import { PanelRight } from 'lucide-react'
import { RIGHT_TABS, TAB_TINT } from './tabs'
import type { RightTab } from './types'

export function SidePanelEmpty({
  availableTabs,
  onOpenTab
}: {
  availableTabs: typeof RIGHT_TABS
  onOpenTab: (id: RightTab) => void
}): React.JSX.Element {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
      <div className="mb-3 flex size-10 items-center justify-center rounded-full border border-[#e3dfd4] bg-[#f6f4ed]">
        <PanelRight className="size-4 text-[#9b978d]" />
      </div>
      <p className="text-[13px] font-medium">右栏没有打开的面板</p>
      <p className="mt-1 max-w-[260px] text-[11px] leading-5 text-[#9b978d]">
        从下面添加一个工具，或按 ⌘\ 隐藏右栏。
      </p>
      <div className="mt-4 grid w-full max-w-[320px] grid-cols-2 gap-1.5">
        {availableTabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onOpenTab(id)}
            className="flex items-center gap-2 rounded-lg border border-[#e3dfd4] bg-[#fbfaf6] px-2.5 py-2 text-left text-[11px] text-[#6d685e] transition-colors hover:border-[#d6d1c3] hover:bg-[#f3f1e9]"
          >
            <Icon className={`size-3.5 shrink-0 ${TAB_TINT[id]}`} />
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
