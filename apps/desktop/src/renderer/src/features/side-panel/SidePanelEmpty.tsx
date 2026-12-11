import { SquarePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
  tabs,
  onOpenTab
}: {
  tabs: typeof RIGHT_TABS
  onOpenTab: (id: RightTab) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Empty className="min-h-0 flex-1 border-0 px-6" style={{ fontFamily: 'var(--font-ui)' }}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SquarePlus />
        </EmptyMedia>
        <EmptyTitle className="text-[13px]">{t('panes.tabs.new')}</EmptyTitle>
        <EmptyDescription className="max-w-[260px] text-[11px] leading-5">
          {t('panes.tabs.emptyDescription')}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="w-full max-w-[220px]">
        <div className="mx-auto flex w-full flex-col items-stretch gap-1.5">
          {tabs.map(({ id, labelKey, icon: Icon }) => (
            <Button
              key={id}
              type="button"
              variant="outline"
              onClick={() => onOpenTab(id)}
              className="h-9 w-full items-center justify-start gap-2 rounded-[var(--radius-control)] px-2.5 text-left text-[11px] font-normal"
            >
              <Icon className={cn('shrink-0', TAB_TINT[id])} data-icon="inline-start" />
              {t(labelKey)}
            </Button>
          ))}
        </div>
      </EmptyContent>
    </Empty>
  )
}
