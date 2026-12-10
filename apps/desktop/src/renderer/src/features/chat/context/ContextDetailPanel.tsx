import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { ContextVisualId } from '@shared/settings'
import { formatCompactNumber } from '@/lib/format'
import { ContextVisualSlot } from '@/features/context-visuals/ContextVisualSlot'
import { getContextVisual } from '@/features/context-visuals/registry'
import type { ContextVisualHandle } from '@/features/context-visuals/types'
import { Hint } from '@/features/hints/Hint'
import { ContextUsageSections } from './ContextUsageSections'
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
  thinking,
  visualId
}: {
  sessionId?: string
  percent: number
  used?: number
  limit?: number
  latest?: TokenUsage
  totals?: TokenUsage
  model?: string
  thinking?: string
  visualId?: ContextVisualId
}): React.JSX.Element {
  const { t } = useTranslation()
  const visualRef = useRef<ContextVisualHandle>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [composition, setComposition] = useState<ContextComposition>()
  const definition = getContextVisual(visualId)
  const usedPercent = percentOf(used, limit, percent)
  const compositionWindow = composition?.contextWindow ?? limit ?? 0
  const compositionSegments =
    composition && compositionWindow > 0
      ? composition.categories.filter((category) => category.depth === 0)
      : []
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
        // Pi has no composition query, or the session is between states.
        // Keep the real usage sections and hide only this optional block.
      })
    return () => {
      live = false
    }
  }, [sessionId])

  const style = definition
    ? ({ '--ctx-visual-width': `${definition.slotWidth}px` } as CSSProperties)
    : undefined

  return (
    <div className={definition ? 'ctx-detail ctx-detail--visual' : 'ctx-detail'} style={style}>
      {definition ? (
        <ContextVisualSlot
          ref={visualRef}
          id={visualId}
          percent={usedPercent}
          used={used}
          limit={limit}
          model={model}
          thinking={thinking}
        />
      ) : null}

      <div className="ctx-detail-main">
        <header className="ctx-detail-head">
          <div>
            <h3>{t('chat.context.detail.window')}</h3>
            <p>{t('chat.context.detail.subtitle')}</p>
          </div>
        </header>

        <div className="ctx-detail-usage">
          <div className="ctx-detail-usage-value">
            <strong>{Math.round(usedPercent)}%</strong>
            <span>{t('chat.context.detail.used')}</span>
          </div>
          <div className="ctx-detail-amount">
            {formatCompactNumber(used)} / {formatCompactNumber(limit)} tok
          </div>
        </div>

        <div
          className="ctx-detail-bar"
          onPointerEnter={() => visualRef.current?.pulse(0.8)}
          onPointerLeave={() => setHovered(null)}
          aria-label={t('chat.context.detail.barLabel')}
        >
          {compositionSegments.length > 0 ? (
            <>
              {compositionSegments.map((category) => {
                const width =
                  compositionWindow > 0 ? (category.tokens / compositionWindow) * 100 : 0
                return (
                  <Hint
                    key={category.id}
                    label={`${t(category.label)} · ${formatCompactNumber(category.tokens)} tokens`}
                  >
                    <span
                      className="ctx-detail-bar-segment"
                      data-category={category.id}
                      style={{
                        width: `${ready ? Math.max(category.tokens > 0 ? 0.6 : 0, Math.min(100, width)) : 0}%`
                      }}
                      data-hovered={hovered === category.id || undefined}
                      onPointerEnter={() => {
                        setHovered(category.id)
                        visualRef.current?.pulse(0.7 + Math.min(0.5, width / 50))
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
                      visualRef.current?.pulse(0.35)
                    }}
                  />
                </Hint>
              ) : null}
            </>
          ) : (
            <>
              <Hint
                label={t('chat.context.detail.tokensUsed', {
                  tokens: formatCompactNumber(used)
                })}
              >
                <span
                  className="ctx-detail-bar-used"
                  style={{ width: `${ready ? usedPercent : 0}%` }}
                  data-hovered={hovered === 'used' || undefined}
                  onPointerEnter={() => {
                    setHovered('used')
                    visualRef.current?.pulse(1.2)
                  }}
                />
              </Hint>
              <Hint
                label={t('chat.context.detail.tokensFree', {
                  tokens: formatCompactNumber(
                    limit !== undefined && used !== undefined
                      ? Math.max(0, limit - used)
                      : undefined
                  )
                })}
              >
                <span
                  className="ctx-detail-bar-free"
                  data-hovered={hovered === 'free' || undefined}
                  onPointerEnter={() => {
                    setHovered('free')
                    visualRef.current?.pulse(0.5)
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
                  : 'Pi'}
              </span>
            </div>
            <div className="ctx-detail-composition">
              {composition.categories.map((category) => (
                <div
                  key={`${category.id}-${category.depth}`}
                  className="ctx-detail-composition-row"
                  data-depth={category.depth || undefined}
                  data-kind={
                    category.id === 'free' ||
                    category.id === 'free-space' ||
                    category.id === 'auto-compact-buffer'
                      ? 'muted'
                      : undefined
                  }
                >
                  <i
                    className="ctx-detail-composition-dot"
                    data-category={category.id}
                    aria-hidden="true"
                  />
                  <span>{t(category.label)}</span>
                  <strong>{formatCompactNumber(category.tokens)}</strong>
                  <em>{category.percent < 0.1 ? '<0.1%' : `${category.percent.toFixed(1)}%`}</em>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <ContextUsageSections latest={latest} totals={totals} model={model} thinking={thinking} />
      </div>
    </div>
  )
}
