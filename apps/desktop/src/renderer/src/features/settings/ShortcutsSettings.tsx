import { Keyboard } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Kbd } from '@/components/ui/kbd'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { RIGHT_TABS } from '@/features/side-panel/tabs'
import { displayShortcut } from './shortcuts'
import { ShortcutSetting } from './ShortcutSetting'
import { Separator } from '@/components/ui/separator'

function paneShortcut(value: string): string {
  if (window.odela.platform === 'darwin') return value
  return value.replace('⌘', 'Ctrl+').replace('⇧', 'Shift+').replace('⌥', 'Alt+')
}

const GLOBAL_SHORTCUTS = [
  { key: 'settings', value: 'Mod+,' },
  { key: 'newSession', value: 'Mod+N' },
  { key: 'toggleRightPanel', value: 'Mod+\\' },
  { key: 'terminal', value: 'Mod+J' },
  { key: 'reasoning', value: 'Shift+Tab' },
  { key: 'stop', value: 'Escape Escape' }
] as const

export function ShortcutsSettings(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-4">
      <ShortcutSetting />
      <Separator />
      <p className="text-xs text-muted-foreground">{t('settings.shortcuts.page.description')}</p>
      <ItemGroup className="gap-2">
        {GLOBAL_SHORTCUTS.map((item) => (
          <Item key={item.key} variant="outline" size="sm">
            <ItemContent>
              <ItemTitle>{t(`settings.shortcuts.page.${item.key}`)}</ItemTitle>
              <ItemDescription>
                {t(`settings.shortcuts.page.${item.key}Description`)}
              </ItemDescription>
            </ItemContent>
            <Kbd>{displayShortcut(item.value)}</Kbd>
          </Item>
        ))}
        {RIGHT_TABS.filter((tab) => !tab.hidden).map((tab) => (
          <Item key={tab.id} variant="outline" size="sm">
            <ItemContent>
              <ItemTitle>{t(tab.labelKey)}</ItemTitle>
              <ItemDescription>{t('settings.shortcuts.page.openPane')}</ItemDescription>
            </ItemContent>
            <Kbd>{paneShortcut(tab.shortcut)}</Kbd>
          </Item>
        ))}
      </ItemGroup>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Keyboard className="size-3.5" />
        {t('settings.shortcuts.page.footer')}
      </div>
    </div>
  )
}
