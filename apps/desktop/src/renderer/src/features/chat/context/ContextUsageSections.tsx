import { useTranslation } from 'react-i18next'
import { formatCompactNumber } from '@/lib/format'
import { levelLabelKey } from '../model-picker/levels'
import type { TokenUsage } from './context-usage'

export function ContextUsageSections({
  latest,
  totals,
  model,
  thinking
}: {
  latest?: TokenUsage
  totals?: TokenUsage
  model?: string
  thinking?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const rows = [
    ['chat.context.detail.rows.input', latest?.inputTokens],
    ['chat.context.detail.rows.output', latest?.outputTokens],
    ['chat.context.detail.rows.reasoning', latest?.reasoningTokens],
    ['chat.context.detail.rows.cacheRead', latest?.cacheReadTokens],
    ['chat.context.detail.rows.cacheWrite', latest?.cacheWriteTokens]
  ].filter((row): row is [string, number] => typeof row[1] === 'number' && Number.isFinite(row[1]))

  const sessionRows = totals
    ? [
        ['chat.context.detail.rows.input', totals.inputTokens],
        ['chat.context.detail.rows.output', totals.outputTokens],
        ['chat.context.detail.rows.reasoning', totals.reasoningTokens],
        ['chat.context.detail.rows.cacheRead', totals.cacheReadTokens],
        ['chat.context.detail.rows.cacheWrite', totals.cacheWriteTokens]
      ].filter((row): row is [string, number] => typeof row[1] === 'number' && row[1] > 0)
    : []

  return (
    <>
      <div className="ctx-detail-facts">
        <div>
          <span>{t('chat.context.detail.model')}</span>
          <strong>{model ? model.split('/').at(-1) : '—'}</strong>
        </div>
        <div>
          <span>{t('chat.context.detail.thinkingLevel')}</span>
          <strong>{thinking ? t(levelLabelKey(thinking)) : '—'}</strong>
        </div>
      </div>

      <section className="ctx-detail-section">
        <div className="ctx-detail-section-head">
          <span>{t('chat.context.detail.latestTurn')}</span>
          {latest?.totalTokens !== undefined ? (
            <span>{formatCompactNumber(latest.totalTokens)} tok</span>
          ) : null}
        </div>
        {rows.length > 0 ? (
          <div className="ctx-detail-token-grid">
            {rows.map(([label, value]) => (
              <div key={label}>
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
        <section className="ctx-detail-section">
          <div className="ctx-detail-section-head">
            <span>{t('chat.context.detail.sessionTotal')}</span>
            {totals?.totalTokens !== undefined ? (
              <span>{formatCompactNumber(totals.totalTokens)} tok</span>
            ) : null}
          </div>
          <div className="ctx-detail-token-grid">
            {sessionRows.map(([label, value]) => (
              <div key={label}>
                <span>{t(label)}</span>
                <strong>{formatCompactNumber(value)}</strong>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  )
}
