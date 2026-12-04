import { useTranslation } from 'react-i18next'
import { useSettings } from './SettingsContext'
import { SettingsRow } from './SettingsRow'
import {
  displayShortcut,
  REASONING_SHORTCUT_OFF,
  REASONING_SHORTCUT_OPTIONS
} from './shortcuts'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

export function ShortcutSetting(): React.JSX.Element {
  const { t } = useTranslation()
  const { settings, set } = useSettings()

  return (
    <SettingsRow
      title={t('settings.shortcuts.reasoning.title')}
      description={t('settings.shortcuts.reasoning.description')}
    >
      <Select
        value={settings.reasoningShortcut}
        onValueChange={(value) => set('reasoningShortcut', value)}
      >
        <SelectTrigger
          size="sm"
          className="w-[168px]"
          aria-label={t('settings.shortcuts.reasoning.aria')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {REASONING_SHORTCUT_OPTIONS.map((value) => (
            <SelectItem key={value} value={value}>
              {displayShortcut(value)}
            </SelectItem>
          ))}
          <SelectItem value={REASONING_SHORTCUT_OFF}>
            {t('settings.shortcuts.reasoning.off')}
          </SelectItem>
        </SelectContent>
      </Select>
    </SettingsRow>
  )
}
