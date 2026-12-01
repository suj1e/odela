import type { DesktopSettings, MonoFontChoice, UiFontChoice } from './settings'
import { fontAvailable } from './appearance'
import { Input } from '@/components/ui/input'
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const UI_FONTS: Array<{ value: UiFontChoice; label: string }> = [
  { value: 'geist', label: 'Geist' },
  { value: 'inter', label: 'Inter' },
  { value: 'noto', label: 'Noto' },
  { value: 'system', label: '系统' },
  { value: 'custom', label: '自定义' }
]

const MONO_FONTS: Array<{ value: MonoFontChoice; label: string }> = [
  { value: 'geist', label: 'Geist Mono' },
  { value: 'system', label: '系统' },
  { value: 'custom', label: '自定义' }
]

export function FontSettings({
  settings,
  set
}: {
  settings: DesktopSettings
  set: <K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]) => void
}): React.JSX.Element {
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
        <FieldTitle>界面字体</FieldTitle>
        <FieldDescription>
          Latin 用打包字体；中文默认 Noto Sans SC，“系统”则用本机字体。
        </FieldDescription>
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
              {font.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>

      {settings.uiFont === 'custom' ? (
        <Field>
          <FieldTitle>界面字体名称</FieldTitle>
          <Input
            value={settings.uiFontCustom}
            placeholder="例如 Fira Sans"
            onChange={(event) => set('uiFontCustom', event.target.value)}
          />
          {customUnavailable ? (
            <FieldDescription className="text-destructive">
              本机未找到该字体，会回退到 Noto Sans SC 与系统字体。
            </FieldDescription>
          ) : null}
        </Field>
      ) : null}

      <Field>
        <FieldTitle>代码字体</FieldTitle>
        <FieldDescription>代码块、行内代码与等宽数字。</FieldDescription>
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
              {font.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>

      {settings.monoFont === 'custom' ? (
        <Field>
          <FieldTitle>代码字体名称</FieldTitle>
          <Input
            value={settings.monoFontCustom}
            placeholder="例如 JetBrains Mono"
            onChange={(event) => set('monoFontCustom', event.target.value)}
          />
          {monoUnavailable ? (
            <FieldDescription className="text-destructive">
              本机未找到该字体，会回退到系统等宽字体。
            </FieldDescription>
          ) : null}
        </Field>
      ) : null}

      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>代码连字</FieldTitle>
          <FieldDescription>让 =&gt;、!== 之类的符号连写；默认关闭。</FieldDescription>
        </FieldContent>
        <Switch
          checked={settings.fontLigatures}
          onCheckedChange={(value) => set('fontLigatures', value)}
        />
      </Field>

      <div className="rounded-lg border border-border bg-state-hover p-3">
        <p className="text-sm" style={{ fontFamily: 'var(--font-ui)' }}>
          今晚 20:30 发版 · Context 46.5k / 512k · 缓存命中 74%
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
