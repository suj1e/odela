import { Monitor, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTheme } from 'next-themes'
import { FieldGroup } from '@/components/ui/field'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { CONTEXT_VISUALS, isContextVisualId } from '@/features/context-visuals/registry'
import { FontSettings } from './FontSettings'
import { Switch } from '@/components/ui/switch'
import { PaletteSetting } from './PaletteSetting'
import { useSettings } from './SettingsContext'
import { SettingsRow } from './SettingsRow'

export function AppearanceSettings(): React.JSX.Element {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  const { settings, set } = useSettings()

  return (
    <FieldGroup className="gap-4">
      <SettingsRow
        title={t('settings.appearance.theme.title')}
        description={t('settings.appearance.theme.description')}
      >
        <ToggleGroup
          type="single"
          size="sm"
          spacing={1}
          value={theme ?? 'system'}
          onValueChange={(value) => {
            if (value === 'light' || value === 'dark' || value === 'system') setTheme(value)
          }}
        >
          <ToggleGroupItem
            value="light"
            variant="outline"
            aria-label={t('settings.appearance.theme.light')}
          >
            <Sun data-icon="inline-start" />
            {t('settings.appearance.theme.light')}
          </ToggleGroupItem>
          <ToggleGroupItem
            value="dark"
            variant="outline"
            aria-label={t('settings.appearance.theme.dark')}
          >
            <Moon data-icon="inline-start" />
            {t('settings.appearance.theme.dark')}
          </ToggleGroupItem>
          <ToggleGroupItem
            value="system"
            variant="outline"
            aria-label={t('settings.appearance.theme.system')}
          >
            <Monitor data-icon="inline-start" />
            {t('settings.appearance.theme.system')}
          </ToggleGroupItem>
        </ToggleGroup>
      </SettingsRow>
      <Separator />
      <SettingsRow
        title={t('settings.appearance.palette.title')}
        description={t('settings.appearance.palette.description')}
      >
        <PaletteSetting
          color={settings.accentColor}
          onChange={(value) => set('accentColor', value)}
        />
      </SettingsRow>
      <Separator />
      <SettingsRow
        title={t('settings.appearance.emptySession.title')}
        description={t('settings.appearance.emptySession.description')}
      >
        <ToggleGroup
          type="single"
          size="sm"
          spacing={1}
          value={settings.emptySessionEffect}
          onValueChange={(value) => {
            if (value === 'skip' || value === 'none') {
              set('emptySessionEffect', value)
            }
          }}
        >
          <ToggleGroupItem value="skip" variant="outline">
            {t('settings.appearance.emptySession.skip')}
          </ToggleGroupItem>
          <ToggleGroupItem value="none" variant="outline">
            {t('settings.appearance.emptySession.none')}
          </ToggleGroupItem>
        </ToggleGroup>
      </SettingsRow>
      <Separator />
      <SettingsRow
        title={t('settings.appearance.contextVisual.title')}
        description={t('settings.appearance.contextVisual.description')}
      >
        <Select
          value={settings.contextVisual}
          onValueChange={(value) => {
            if (isContextVisualId(value)) set('contextVisual', value)
          }}
        >
          <SelectTrigger
            className="w-[190px]"
            aria-label={t('settings.appearance.contextVisual.aria')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {CONTEXT_VISUALS.map((visual) => (
                <SelectItem key={visual.id} value={visual.id}>
                  {t(visual.labelKey)}
                </SelectItem>
              ))}
              <SelectItem value="none">
                {t('settings.appearance.contextVisual.none')}
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </SettingsRow>
      <Separator />
      <SettingsRow
        title={t('settings.conversation.groupResearch.title')}
        description={t('settings.conversation.groupResearch.description')}
      >
        <Switch
          checked={settings.groupResearch}
          onCheckedChange={(value) => set('groupResearch', value)}
        />
      </SettingsRow>
      <Separator />
      <FontSettings settings={settings} set={set} />
    </FieldGroup>
  )
}
