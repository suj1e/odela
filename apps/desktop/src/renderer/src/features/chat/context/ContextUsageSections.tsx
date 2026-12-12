import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { formatCompactNumber } from '@/lib/format'
import type { TokenUsage } from './context-usage'

const ROW_KEYS: Array<[keyof TokenUsage, string]> = [
  ['inputTokens', 'chat.context.detail.rows.input'],
  ['outputTokens', 'chat.context.detail.rows.output'],
  ['reasoningTokens', 'chat.context.detail.rows.reasoning'],
  ['cacheReadTokens', 'chat.context.detail.rows.cacheRead'],
  ['cacheWriteTokens', 'chat.context.detail.rows.cacheWrite']
]

function rowsFor(usage: TokenUsage | undefined, positiveOnly = false): Array<[string, number]> {
  if (!usage) return []
  return ROW_KEYS.flatMap(([key, label]) => {
    const value = usage[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) return []
    if (positiveOnly && value <= 0) return []
    return [[label, value]]
  })
}

export function ContextUsageSections({
  latest,
  totals
}: {
  latest?: TokenUsage
  totals?: TokenUsage
}): React.JSX.Element {
  const { t } = useTranslation()
  const latestRows = rowsFor(latest)
  const sessionRows = rowsFor(totals, true)

  return (
    <div className={cn('ctx-usage-columns', sessionRows.length === 0 && 'is-single')}>
      <section className="ctx-usage-section">
        <div className="ctx-usage-head">
          <span>{t('chat.context.detail.latestTurn')}</span>
          {latest?.totalTokens !== undefined ? (
            <span>{formatCompactNumber(latest.totalTokens)} tok</span>
          ) : null}
        </div>
        {latestRows.length > 0 ? (
          <div className="ctx-usage-grid">
            {latestRows.map(([label, value]) => (
              <div key={label} className="ctx-usage-cell">
                <span>{t(label)}</span>
                <strong>{formatCompactNumber(value)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="ctx-detail-empty">{t('chat.context.detail.empty')}</p>
        )}
      </section>

      {sessionRows.length > 0 ? (
        <section className="ctx-usage-section">
          <div className="ctx-usage-head">
            <span>{t('chat.context.detail.sessionTotal')}</span>
            {totals?.totalTokens !== undefined ? (
              <span>{formatCompactNumber(totals.totalTokens)} tok</span>
            ) : null}
          </div>
          <div className="ctx-usage-grid">
            {sessionRows.map(([label, value]) => (
              <div key={label} className="ctx-usage-cell">
                <span>{t(label)}</span>
                <strong>{formatCompactNumber(value)}</strong>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
