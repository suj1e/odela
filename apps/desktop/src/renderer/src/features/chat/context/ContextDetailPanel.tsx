import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTheme } from 'next-themes'
import { Badge } from '@/components/ui/badge'
import { formatCompactNumber } from '@/lib/format'
import { readAccentColor, resolvePalette } from '@/features/settings/palette'
import { levelLabelKey } from '../model-picker/levels'
import { ContextCompositionChart } from './ContextCompositionChart'
import { ContextUsageSections } from './ContextUsageSections'
import {
  buildChartData,
  type ContextChartMode,
  type ContextChartRow
} from './context-chart'
import { parseContextComposition, type ContextComposition } from './context-composition'
import type { TokenUsage } from './context-usage'

function percentOf(percent: number, used: number | undefined, limit: number | undefined): number {
  if (Number.isFinite(percent)) return Math.max(0, Math.min(100, percent))
  if (used !== undefined && limit) return Math.max(0, Math.min(100, (used / limit) * 100))
  return 0
}

export function ContextDetailPanel({
  sessionId,
  percent,
  used,
  limit,
  latest,
  totals,
  model,
  thinking
}: {
  sessionId?: string
  percent: number
  used?: number
  limit?: number
  latest?: TokenUsage
  totals?: TokenUsage
  model?: string
  thinking?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const { resolvedTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  const [composition, setComposition] = useState<ContextComposition>()
  const [loading, setLoading] = useState(Boolean(sessionId))
  const [mode, setMode] = useState<ContextChartMode>('radial')
  const [hovered, setHovered] = useState<string | null>(null)
  const shownPercent = percentOf(percent, used, limit)

  useEffect(() => {
    if (!sessionId) {
      setComposition(undefined)
      setLoading(false)
      return
    }
    let live = true
    setLoading(true)
    setComposition(undefined)
    setHovered(null)
    void window.odela.core
      .sessionQuery(sessionId, 'context')
      .then((data) => {
        if (!live) return
        setComposition(
          parseContextComposition(typeof data.text === 'string' ? data.text : undefined)
        )
      })
      .catch(() => {
        if (live) setComposition(undefined)
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [sessionId])

  const accent = useMemo(
    () => resolvePalette(readAccentColor(), dark).brand1,
    [dark]
  )
  const chartData = useMemo(
    () =>
      buildChartData({
        categories: composition?.categories,
        windowTokens: composition?.contextWindow ?? limit ?? 0,
        used,
        limit,
        accent
      }),
    [composition, limit, used, accent]
  )
  const hasComposition = Boolean(composition && composition.categories.length > 0)
  const listRows: ContextChartRow[] = hasComposition
    ? (composition?.categories ?? [])
    : chartData.segments

  return (
    <div className="ctx-detail">
      <div className="ctx-detail-scroll">
        <header className="ctx-detail-head">
          <div>
            <h3>{t('chat.context.detail.window')}</h3>
            <p>{t('chat.context.detail.subtitle')}</p>
          </div>
          <span className="sr-only">
            {t('chat.context.meter.aria', { percent: Math.round(shownPercent) })}
          </span>
        </header>

        <div className="ctx-detail-meta">
          <div className="ctx-detail-total">
            <strong>{formatCompactNumber(used)}</strong>
            <span>
              {limit
                ? t('chat.context.detail.totalOf', { limit: formatCompactNumber(limit) })
                : t('chat.context.detail.tokensUsedOnly')}
            </span>
          </div>
          <div className="ctx-detail-chips">
            {model ? (
              <Badge variant="outline" className="ctx-detail-chip">
                <i className="ctx-chip-dot" aria-hidden="true" />
                {model.split('/').at(-1)}
              </Badge>
            ) : null}
            {thinking ? (
              <Badge variant="outline" className="ctx-detail-chip">
                {t(levelLabelKey(thinking))}
              </Badge>
            ) : null}
          </div>
        </div>

        <ContextCompositionChart
          data={chartData}
          rows={listRows}
          percent={shownPercent}
          loading={loading}
          hasComposition={hasComposition}
          mode={mode}
          onModeChange={setMode}
          hovered={hovered}
          onHover={setHovered}
        />

        <div className="ctx-detail-rule" />
        <ContextUsageSections latest={latest} totals={totals} />
      </div>
    </div>
  )
}
