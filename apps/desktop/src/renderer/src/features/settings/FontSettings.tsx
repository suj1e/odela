import { useTranslation } from 'react-i18next'
import type { DesktopSettings, MonoFontChoice, UiFontChoice } from './settings'
import { fontAvailable } from './appearance'
import { Input } from '@/components/ui/input'
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const UI_FONTS: Array<{ value: UiFontChoice; labelKey: string }> = [
  { value: 'geist', labelKey: 'settings.fonts.geist' },
  { value: 'inter', labelKey: 'settings.fonts.inter' },
  { value: 'noto', labelKey: 'settings.fonts.noto' },
  { value: 'system', labelKey: 'settings.fonts.system' },
  { value: 'custom', labelKey: 'settings.fonts.custom' }
]

const MONO_FONTS: Array<{ value: MonoFontChoice; labelKey: string }> = [
  { value: 'geist', labelKey: 'settings.fonts.geistMono' },
  { value: 'system', labelKey: 'settings.fonts.system' },
  { value: 'custom', labelKey: 'settings.fonts.custom' }
]

export function FontSettings({
  settings,
  set
}: {
  settings: DesktopSettings
  set: <K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const customUnavailable =
    settings.uiFont === 'custom' &&
    settings.uiFontCustom.trim() !== '' &&
    !fontAvailable(settings.uiFontCustom)
  const monoUnavailable =
    settings.monoFont === 'custom' &&
    settings.monoFontCustom.trim() !== '' &&
    !fontAvailable(settings.monoFontCustom)

  return (
    <>
      <Field>
        <FieldTitle>{t('settings.fonts.ui.title')}</FieldTitle>
        <FieldDescription>{t('settings.fonts.ui.description')}</FieldDescription>
        <ToggleGroup
          type="single"
          size="sm"
          spacing={1}
          value={settings.uiFont}
          onValueChange={(value) => {
            if (UI_FONTS.some((item) => item.value === value)) set('uiFont', value as UiFontChoice)
          }}
        >
          {UI_FONTS.map((font) => (
            <ToggleGroupItem key={font.value} value={font.value} variant="outline">
              {t(font.labelKey)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>

      {settings.uiFont === 'custom' ? (
        <Field>
          <FieldTitle>{t('settings.fonts.uiCustom.title')}</FieldTitle>
          <Input
            value={settings.uiFontCustom}
            placeholder={t('settings.fonts.uiCustom.placeholder')}
            onChange={(event) => set('uiFontCustom', event.target.value)}
          />
          {customUnavailable ? (
            <FieldDescription className="text-destructive">
              {t('settings.fonts.uiCustom.unavailable')}
            </FieldDescription>
          ) : null}
        </Field>
      ) : null}

      <Field>
        <FieldTitle>{t('settings.fonts.mono.title')}</FieldTitle>
        <FieldDescription>{t('settings.fonts.mono.description')}</FieldDescription>
        <ToggleGroup
          type="single"
          size="sm"
          spacing={1}
          value={settings.monoFont}
          onValueChange={(value) => {
            if (MONO_FONTS.some((item) => item.value === value))
              set('monoFont', value as MonoFontChoice)
          }}
        >
          {MONO_FONTS.map((font) => (
            <ToggleGroupItem key={font.value} value={font.value} variant="outline">
              {t(font.labelKey)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>

      {settings.monoFont === 'custom' ? (
        <Field>
          <FieldTitle>{t('settings.fonts.monoCustom.title')}</FieldTitle>
          <Input
            value={settings.monoFontCustom}
            placeholder={t('settings.fonts.monoCustom.placeholder')}
            onChange={(event) => set('monoFontCustom', event.target.value)}
          />
          {monoUnavailable ? (
            <FieldDescription className="text-destructive">
              {t('settings.fonts.monoCustom.unavailable')}
            </FieldDescription>
          ) : null}
        </Field>
      ) : null}

      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>{t('settings.fonts.ligatures.title')}</FieldTitle>
          <FieldDescription>{t('settings.fonts.ligatures.description')}</FieldDescription>
        </FieldContent>
        <Switch
          checked={settings.fontLigatures}
          onCheckedChange={(value) => set('fontLigatures', value)}
        />
      </Field>

      <div className="rounded-lg border border-border bg-state-hover p-3">
        <p className="text-sm" style={{ fontFamily: 'var(--font-ui)' }}>
          {t('settings.fonts.preview')}
        </p>
        <pre
          className="mt-2 overflow-x-auto text-xs text-muted-foreground"
          style={{ fontFamily: 'var(--font-code)' }}
        >
          const retry = (n: number) =&gt; n !== 0 &amp;&amp; n &gt;= 2 ? 'ok' : 'retry'
        </pre>
      </div>
    </>
  )
}
