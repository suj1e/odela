import { PanelRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@/components/ui/empty'
import { cn } from 'cn'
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
    <Empty className="min-h-0 flex-1 border-0 px-6">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <PanelRight />
        </EmptyMedia>
        <EmptyTitle className="text-[13px]">右栏没有打开的面板</EmptyTitle>
        <EmptyDescription className="max-w-[260px] text-[11px] leading-5">
          从下面添加一个工具，或按 ⌘\ 隐藏右栏。
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-[320px]">
        <div className="grid w-full grid-cols-2 gap-1.5">
          {availableTabs.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              type="button"
              variant="outline"
              onClick={() => onOpenTab(id)}
              className="h-auto items-center justify-start gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-normal"
            >
              <Icon className={cn('shrink-0', TAB_TINT[id])} data-icon="inline-start" />
              {label}
            </Button>
          ))}
        </div>
      </EmptyContent>
    </Empty>
  )
}
