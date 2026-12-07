import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { MAX_ISLAND_SPACING, MIN_ISLAND_SPACING, normalizeIslandSpacing } from './settings'

export function IslandSpacingSetting({
  value,
  onChange
}: {
  value: number
  onChange: (value: number) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const commit = (): void => {
    const next = normalizeIslandSpacing(Number(draft), value)
    setDraft(String(next))
    onChange(next)
  }

  return (
    <div className="flex items-center gap-1.5">
      <Input
        type="number"
        inputMode="decimal"
        min={MIN_ISLAND_SPACING}
        max={MAX_ISLAND_SPACING}
        step={0.1}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
        className="h-8 w-20 text-right tabular-nums"
        aria-label={t('settings.appearance.island.title')}
      />
      <span className="text-xs text-muted-foreground">px</span>
    </div>
  )
}
