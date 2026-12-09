import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'

export interface SettingsNavItem {
  value: string
  label: string
  description: string
  icon: LucideIcon
  group: string
}

export function SettingsNav({ sections }: { sections: SettingsNavItem[] }): React.JSX.Element {
  const { t } = useTranslation()
  let lastGroup = ''

  return (
    <TabsList
      aria-label={t('settings.nav.ariaLabel')}
      className="flex w-full flex-col items-stretch gap-0.5 bg-transparent p-0"
    >
      {sections.map((section, index) => {
        const Icon = section.icon
        const showGroup = section.group !== lastGroup
        lastGroup = section.group
        return (
          <div key={section.value} className="contents">
            {showGroup ? (
              <div
                role="presentation"
                className={`flex w-full items-center ps-3 pe-2 pb-1 text-left text-[13px] font-medium text-muted-foreground ${index === 0 ? 'pt-1' : 'pt-3'}`}
              >
                {t(`settings.nav.groups.${section.group}`)}
              </div>
            ) : null}
            <TabsTrigger
              value={section.value}
              title={section.label}
              className="relative flex h-9 w-full min-w-0 flex-none items-center justify-start! gap-2 overflow-hidden rounded-lg border-0 bg-transparent ps-3 pe-2 text-left text-[13px] font-normal text-muted-foreground transition-colors before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-sidebar-ring before:opacity-0 before:transition-opacity hover:bg-state-hover hover:text-foreground data-[state=active]:bg-state-active data-[state=active]:text-foreground data-[state=active]:before:opacity-100 focus-visible:ring-2 focus-visible:ring-sidebar-ring/70 focus-visible:outline-none"
            >
              <Icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-left">{section.label}</span>
            </TabsTrigger>
          </div>
        )
      })}
    </TabsList>
  )
}
