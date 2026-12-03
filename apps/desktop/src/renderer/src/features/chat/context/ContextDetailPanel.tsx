import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTheme } from 'next-themes'
import { formatCompactNumber } from '@/lib/format'
import { Badge } from '@/components/ui/badge'
import { Hint } from '@/features/hints/Hint'
import { levelLabelKey } from '../model-picker/levels'
import { ContextVial, type ContextVialHandle } from './ContextVial'
import { parseContextComposition, type ContextComposition } from './context-composition'
import type { TokenUsage } from './context-usage'

function percentOf(used: number | undefined, limit: number | undefined, percent: number): number {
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
  const vialRef = useRef<ContextVialHandle>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [composition, setComposition] = useState<ContextComposition>()
  const usedPercent = percentOf(used, limit, percent)
  const freePercent = 100 - usedPercent
  const dark = resolvedTheme === 'dark'
  const compositionWindow = composition?.contextWindow ?? limit ?? 0
  const compositionSegments = composition && compositionWindow > 0 ? composition.categories.filter((category) => category.depth === 0) : []
  const compositionTokens = compositionSegments.reduce((sum, category) => sum + category.tokens, 0)
  const remainingTokens = Math.max(0, compositionWindow - compositionTokens)
  const remainingPercent = compositionWindow > 0 ? (remainingTokens / compositionWindow) * 100 : 0
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  useEffect(() => {
    if (!sessionId) return
    let live = true
    void window.odela.core
      .sessionQuery(sessionId, 'context')
      .then((data) => {
        if (!live) return
        const parsed = parseContextComposition(typeof data.text === 'string' ? data.text : undefined)
        if (parsed) setComposition(parsed)
      })
      .catch(() => {
        // OMP may be unavailable, Pi has no composition query, or the session
        // is between states. Keep the real usage sections and hide only this.
      })
    return () => {
      live = false
    }
  }, [sessionId])
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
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
    <div className="ctx-detail">
      <aside className="ctx-detail-rail">
        <div className="ctx-detail-kicker">CTX</div>
        <strong className="ctx-detail-percent">{Math.round(usedPercent)}%</strong>
        <ContextVial
          ref={vialRef}
          percent={usedPercent}
          limit={limit ?? 0}
          dark={dark}
          reducedMotion={reducedMotion}
        />
        <div className="ctx-detail-tokens">
          {formatCompactNumber(used)} / {formatCompactNumber(limit)}
        </div>
        <div className="ctx-detail-unit">tokens</div>
      </aside>

      <div className="ctx-detail-main">
        <header className="ctx-detail-head">
          <div>
            <h3>{t('chat.context.detail.window')}</h3>
            <p>
              {t('chat.context.detail.usedFree', {
                used: Math.round(usedPercent),
                free: Math.max(0, Math.round(freePercent))
              })}
            </p>
          </div>
          <Badge variant="outline">{t('chat.context.detail.currentSession')}</Badge>
        </header>

        <div className="ctx-detail-amount">
          {formatCompactNumber(used)} / {formatCompactNumber(limit)} tok
        </div>

        <div
          className="ctx-detail-bar"
          onPointerEnter={() => vialRef.current?.pulse(0.8)}
          onPointerLeave={() => setHovered(null)}
          aria-label={t('chat.context.detail.barLabel')}
        >
          {compositionSegments.length > 0 ? (
            <>
              {compositionSegments.map((category) => {
                const width = compositionWindow > 0 ? (category.tokens / compositionWindow) * 100 : 0
                return (
                  <Hint
                    key={category.id}
                    label={`${t(category.label)} · ${formatCompactNumber(category.tokens)} tokens`}
                  >
                    <span
                      className="ctx-detail-bar-segment"
                      data-category={category.id}
                      style={{ width: `${ready ? Math.max(category.tokens > 0 ? 0.6 : 0, Math.min(100, width)) : 0}%` }}
                      data-hovered={hovered === category.id || undefined}
                      onPointerEnter={() => {
                        setHovered(category.id)
                        vialRef.current?.pulse(0.7 + Math.min(0.5, width / 50))
                      }}
                    />
                  </Hint>
                )
              })}
              {remainingPercent > 0.15 ? (
                <Hint
                  label={t('chat.context.detail.freeBar', {
                    tokens: formatCompactNumber(remainingTokens)
                  })}
                >
                  <span
                    className="ctx-detail-bar-segment"
                    data-category="free"
                    style={{ width: `${ready ? remainingPercent : 0}%`, flex: '1 0 auto' }}
                    data-hovered={hovered === 'free' || undefined}
                    onPointerEnter={() => {
                      setHovered('free')
                      vialRef.current?.pulse(0.35)
                    }}
                  />
                </Hint>
              ) : null}
            </>
          ) : (
            <>
              <Hint label={t('chat.context.detail.tokensUsed', { tokens: formatCompactNumber(used) })}>
                <span
                  className="ctx-detail-bar-used"
                  style={{ width: `${ready ? usedPercent : 0}%` }}
                  data-hovered={hovered === 'used' || undefined}
                  onPointerEnter={() => {
                    setHovered('used')
                    vialRef.current?.pulse(1.2)
                  }}
                />
              </Hint>
              <Hint
                label={t('chat.context.detail.tokensFree', {
                  tokens: formatCompactNumber(
                    limit !== undefined && used !== undefined ? Math.max(0, limit - used) : undefined
                  )
                })}
              >
                <span
                  className="ctx-detail-bar-free"
                  data-hovered={hovered === 'free' || undefined}
                  onPointerEnter={() => {
                    setHovered('free')
                    vialRef.current?.pulse(0.5)
                  }}
                />
              </Hint>
            </>
          )}
        </div>

        {composition ? (
          <section className="ctx-detail-section">
            <div className="ctx-detail-section-head">
              <span>{t('chat.context.detail.composition')}</span>
              <span>
                {composition.contextWindow
                  ? t('chat.context.detail.windowSuffix', {
                      window: formatCompactNumber(composition.contextWindow)
                    })
                  : 'OMP'}
              </span>
            </div>
            <div className="ctx-detail-composition">
              {composition.categories.map((category) => (
                <div
                  key={`${category.id}-${category.depth}`}
                  className="ctx-detail-composition-row"
                  data-depth={category.depth || undefined}
                  data-kind={category.id === 'free' || category.id === 'free-space' || category.id === 'auto-compact-buffer' ? 'muted' : undefined}
                >
                  <i className="ctx-detail-composition-dot" data-category={category.id} aria-hidden="true" />
                  <span>{t(category.label)}</span>
                  <strong>{formatCompactNumber(category.tokens)}</strong>
                  <em>{category.percent < 0.1 ? '<0.1%' : `${category.percent.toFixed(1)}%`}</em>
                </div>
              ))}
            </div>
          </section>
        ) : null}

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
      </div>
    </div>
  )
}
