import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ImagePlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { backgroundImageUrl } from '@shared/background'
import type {
  BackgroundPreset,
  BackgroundSettings as BackgroundValue
} from '@shared/settings'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { AMBIENT_BACKGROUNDS, ambientBackground } from '@/features/background/ambient'
import { useSettings } from './SettingsContext'
import { SettingsRow } from './SettingsRow'

const PRESETS: Record<BackgroundPreset, Partial<BackgroundValue>> = {
  frosted: { blur: 28, scrim: 24, surfaceOpacity: 68 },
  cinematic: { blur: 4, scrim: 38, surfaceOpacity: 80 },
  airy: { blur: 36, scrim: 12, surfaceOpacity: 56 }
}

export function BackgroundSettings(): React.JSX.Element {
  const { t } = useTranslation()
  const { settings, replace, setMany } = useSettings()
  const background = settings.background
  const [busy, setBusy] = useState(false)

  function update(patch: Partial<BackgroundValue>): void {
    setMany({ background: { ...background, ...patch } })
  }

  function updatePreset(preset: BackgroundPreset): void {
    update({ preset, ...PRESETS[preset] })
  }

  async function choose(): Promise<void> {
    setBusy(true)
    try {
      const next = await window.odela.background.choose()
      if (next) replace(next)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('settings.background.errors.choose'))
    } finally {
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    setBusy(true)
    try {
      replace(await window.odela.background.remove())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('settings.background.errors.remove'))
    } finally {
      setBusy(false)
    }
  }

  async function reset(): Promise<void> {
    setBusy(true)
    try {
      replace(await window.odela.background.reset())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('settings.background.errors.reset'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SettingsRow
        title={t('settings.background.title')}
        description={t('settings.background.description')}
      >
        <Button variant="outline" size="sm" onClick={() => void reset()} disabled={busy}>
          {t('settings.background.reset')}
        </Button>
      </SettingsRow>

      <BackgroundPreview background={background} />

      <SettingsRow
        title={t('settings.background.mode.title')}
        description={t('settings.background.mode.description')}
      >
        <ToggleGroup
          type="single"
          size="sm"
          spacing={1}
          value={background.mode}
          onValueChange={(value) => {
            if (value === 'native' || value === 'ambient' || value === 'image') {
              update({ mode: value })
            }
          }}
        >
          <ToggleGroupItem value="native" variant="outline">
            {t('settings.background.mode.native')}
          </ToggleGroupItem>
          <ToggleGroupItem value="ambient" variant="outline">
            {t('settings.background.mode.ambient')}
          </ToggleGroupItem>
          <ToggleGroupItem value="image" variant="outline">
            {t('settings.background.mode.image')}
          </ToggleGroupItem>
        </ToggleGroup>
      </SettingsRow>

      {background.mode === 'image' ? (
        <SettingsRow
          title={t('settings.background.image.title')}
          description={t('settings.background.image.description')}
        >
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void choose()} disabled={busy}>
              <ImagePlus data-icon="inline-start" />
              {background.image
                ? t('settings.background.image.replace')
                : t('settings.background.image.choose')}
            </Button>
            {background.image ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void remove()}
                disabled={busy}
              >
                <Trash2 data-icon="inline-start" />
                {t('settings.background.image.remove')}
              </Button>
            ) : null}
          </div>
        </SettingsRow>
      ) : null}

      {background.mode === 'ambient' ? (
        <SettingsRow
          title={t('settings.background.ambient.title')}
          description={t('settings.background.ambient.description')}
        >
          <div className="grid grid-cols-4 gap-2">
            {AMBIENT_BACKGROUNDS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-pressed={background.ambientId === item.id}
                className="h-10 w-14 rounded-md border border-border/70 text-[9px] font-medium text-foreground/80 shadow-xs transition-[border-color,transform] hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[selected=true]:border-foreground/60"
                data-selected={background.ambientId === item.id}
                style={{ background: item.css }}
                onClick={() => update({ ambientId: item.id })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </SettingsRow>
      ) : null}

      <Separator />

      <SettingsRow
        title={t('settings.background.preset.title')}
        description={t('settings.background.preset.description')}
      >
        <ToggleGroup
          type="single"
          size="sm"
          spacing={1}
          value={background.preset}
          onValueChange={(value) => {
            if (value === 'frosted' || value === 'cinematic' || value === 'airy') {
              updatePreset(value)
            }
          }}
        >
          <ToggleGroupItem value="frosted" variant="outline">
            {t('settings.background.preset.frosted')}
          </ToggleGroupItem>
          <ToggleGroupItem value="cinematic" variant="outline">
            {t('settings.background.preset.cinematic')}
          </ToggleGroupItem>
          <ToggleGroupItem value="airy" variant="outline">
            {t('settings.background.preset.airy')}
          </ToggleGroupItem>
        </ToggleGroup>
      </SettingsRow>

      {background.mode === 'image' && background.image ? (
        <SettingsRow
          title={t('settings.background.image.fit')}
          description={t('settings.background.image.focal')}
        >
          <div className="flex items-center gap-2">
            <Select
              value={background.image.fit}
              onValueChange={(value) => {
                if (value === 'cover' || value === 'contain') {
                  update({ image: { ...background.image!, fit: value } })
                }
              }}
            >
              <SelectTrigger className="w-24" aria-label={t('settings.background.image.fitLabel')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cover">{t('settings.background.image.cover')}</SelectItem>
                <SelectItem value="contain">{t('settings.background.image.contain')}</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={background.image.focal}
              onValueChange={(value) => {
                if (value === 'center' || value === 'top' || value === 'bottom') {
                  update({ image: { ...background.image!, focal: value } })
                }
              }}
            >
              <SelectTrigger className="w-24" aria-label={t('settings.background.image.focalLabel')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['center', 'top', 'bottom'] as const).map((focal) => (
                  <SelectItem key={focal} value={focal}>
                    {t(`settings.background.image.focal.${focal}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </SettingsRow>
      ) : null}

      <SliderRow
        label={t('settings.background.blur')}
        value={background.blur}
        min={0}
        max={40}
        unit="px"
        onChange={(value) => update({ blur: value })}
      />
      <SliderRow
        label={t('settings.background.scrim')}
        value={background.scrim}
        min={0}
        max={70}
        onChange={(value) => update({ scrim: value })}
      />
      <SliderRow
        label={t('settings.background.surfaceOpacity')}
        value={background.surfaceOpacity}
        min={0}
        max={100}
        onChange={(value) => update({ surfaceOpacity: value })}
      />
    </>
  )
}

function SliderRow({
  label,
  value,
  min,
  max,
  unit = '%',
  onChange
}: {
  label: string
  value: number
  min: number
  max: number
  unit?: string
  onChange: (value: number) => void
}): React.JSX.Element {
  return (
    <SettingsRow title={label} description={`${value}${unit}`}>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={label}
        className="h-1.5 w-32 cursor-pointer accent-[var(--brand-1)]"
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </SettingsRow>
  )
}

function BackgroundPreview({
  background
}: {
  background: BackgroundValue
}): React.JSX.Element {
  const ambient = background.mode === 'ambient' ? ambientBackground(background.ambientId) : null
  const image = background.mode === 'image' ? background.image : null
  return (
    <div
      className="relative h-28 overflow-hidden rounded-xl border border-border/70 bg-canvas"
      style={
        image
          ? {
              backgroundImage: `url("${backgroundImageUrl(image)}")`,
              backgroundSize: image.fit,
              backgroundPosition: image.focal
            }
          : ambient
            ? { background: ambient.css }
            : undefined
      }
    >
      <div
        className="absolute inset-0"
        style={{
          background: `color-mix(in srgb, var(--canvas) ${Math.max(background.scrim, 8)}%, transparent)`
        }}
      />
      <div className="absolute inset-x-3 top-3 flex gap-2">
        <div className="h-4 w-16 rounded-md bg-[var(--app-sidebar-surface)]" />
        <div className="h-4 w-24 rounded-md bg-[var(--app-workspace-surface)]" />
      </div>
      <div className="absolute inset-x-3 bottom-3 h-10 rounded-lg bg-[var(--app-workspace-surface)] backdrop-blur-md" />
    </div>
  )
}
