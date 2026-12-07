import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'

export interface SettingsNavItem {
  value: string
  label: string
  description: string
  icon: LucideIcon
}

export function SettingsNav({ sections }: { sections: SettingsNavItem[] }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <TabsList
      aria-label={t('settings.nav.ariaLabel')}
      className="flex w-full flex-col items-stretch gap-0.5 bg-transparent p-0"
    >
      {sections.map((section) => {
        const Icon = section.icon
        return (
          <TabsTrigger
            key={section.value}
            value={section.value}
            style={{ borderWidth: 0 }}
            title={section.label}
            className="h-9 min-w-0 flex-none justify-start gap-1.5 overflow-hidden rounded-md border-0 ps-2.5 pe-2 text-[13px] font-normal text-muted-foreground data-[state=active]:border-transparent data-[state=active]:bg-state-active data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-transparent focus-visible:ring-1 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Icon className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{section.label}</span>
          </TabsTrigger>
        )
      })}
    </TabsList>
  )
}
