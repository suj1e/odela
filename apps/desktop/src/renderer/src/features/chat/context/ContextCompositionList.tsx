import { useTranslation } from 'react-i18next'
import { formatCompactNumber } from '@/lib/format'
import { categoryColor, isFreeCategory, type ContextChartRow } from './context-chart'

export function ContextCompositionList({
  rows,
  hovered,
  onHover
}: {
  rows: ContextChartRow[]
  hovered: string | null
  onHover: (id: string | null) => void
}): React.JSX.Element {
  const { t } = useTranslation()

  if (rows.length === 0) {
    return (
      <div className="ctx-chart-empty">
        <p>{t('chat.context.detail.compositionUnavailable')}</p>
      </div>
    )
  }

  return (
    <ul
      className="ctx-chart-list"
      onPointerLeave={() => onHover(null)}
      aria-label={t('chat.context.detail.composition')}
    >
      {rows.map((row) => {
        const free = isFreeCategory(row.id) || row.free === true
        return (
          <li
            key={`${row.id}-${row.depth}`}
            className="ctx-chart-row"
            data-depth={row.depth || undefined}
            data-free={free ? 'true' : undefined}
            data-hovered={hovered === row.id ? 'true' : undefined}
            title={t(row.label)}
            onPointerEnter={() => onHover(row.depth === 0 ? row.id : null)}
          >
            <i
              className="ctx-chart-dot"
              style={{ background: row.color ?? categoryColor(row.id) }}
              aria-hidden="true"
            />
            <span className="ctx-chart-name">{t(row.label)}</span>
            <span className="ctx-chart-tokens">{formatCompactNumber(row.tokens)}</span>
            <span className="ctx-chart-percent">
              {row.percent > 0 && row.percent < 0.1 ? '<0.1%' : `${row.percent.toFixed(1)}%`}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
