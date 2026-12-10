import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { HexColorPicker } from 'react-colorful'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ACCENT_PRESETS, normalizeAccent } from './palette'

const HEX_PATTERN = /^#[0-9a-f]{6}$/i

export function PaletteSetting({
  color,
  onChange
}: {
  color: string
  onChange: (value: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(color)

  useEffect(() => {
    setDraft(color)
  }, [color])

  function commit(value: string): void {
    const next = normalizeAccent(value)
    setDraft(next)
    onChange(next)
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-2 font-mono text-xs">
          <span
            aria-hidden
            className="size-4 rounded-full border border-border"
            style={{ background: color }}
          />
          {color}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto space-y-3 p-3">
        <HexColorPicker
          color={HEX_PATTERN.test(draft) ? draft : color}
          onChange={setDraft}
          onChangeEnd={commit}
          aria-label={t('settings.palette.ariaLabel')}
        />
        <Input
          value={draft}
          aria-label={t('settings.palette.hexAriaLabel')}
          className="h-8 font-mono text-xs"
          spellCheck={false}
          onChange={(event) => {
            const value = event.target.value
            setDraft(value)
            if (HEX_PATTERN.test(value)) onChange(value.toLowerCase())
          }}
          onBlur={() => {
            if (HEX_PATTERN.test(draft)) commit(draft)
            else setDraft(color)
          }}
        />
        <div className="flex items-center gap-2">
          {ACCENT_PRESETS.map((preset) => (
            <Button
              key={preset.color}
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={t(`settings.palette.presets.${preset.id}`)}
              title={t(`settings.palette.presets.${preset.id}`)}
              aria-pressed={color.toLowerCase() === preset.color}
              className={cn(
                "flex size-6 items-center justify-center rounded-full border-2 p-0",
                color.toLowerCase() === preset.color && "border-foreground"
              )}
              style={{ background: preset.color }}
              onClick={() => commit(preset.color)}
            >
              {color.toLowerCase() === preset.color ? (
                <Check className="size-3.5 text-white mix-blend-difference" aria-hidden />
              ) : null}
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
