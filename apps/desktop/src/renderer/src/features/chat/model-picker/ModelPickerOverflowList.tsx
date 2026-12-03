import { useTranslation } from 'react-i18next'
import type { ModelPickerRow } from '@shared/chat'
import { Button } from '@/components/ui/button'
import { modelKey } from './levels'

export function ModelPickerOverflowList({
  rows,
  codes,
  selectedKey,
  onChoose
}: {
  rows: ModelPickerRow[]
  codes: Map<string, string>
  selectedKey?: string
  onChoose: (row: ModelPickerRow) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div
      className="model-picker-overflow-list"
      aria-label={t('chat.modelPicker.dialog.overflowListLabel')}
    >
      {rows.slice(0, 8).map((row) => {
        const key = modelKey(row)
        return (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={key === selectedKey ? 'secondary' : 'outline'}
            className="h-7 max-w-64 justify-start gap-2 px-2 text-[11px]"
            onClick={() => onChoose(row)}
          >
            <span className="shrink-0 font-mono text-[9px] text-muted-foreground">
              {key ? codes.get(key) : '??'}
            </span>
            <span className="truncate">{row.name}</span>
          </Button>
        )
      })}
      {rows.length > 8 ? (
        <span className="self-center text-[10px] text-muted-foreground">
          {t('chat.modelPicker.dialog.overflowMore', { count: rows.length - 8 })}
        </span>
      ) : null}
    </div>
  )
}
