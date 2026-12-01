import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import { formatCompactNumber } from '@/lib/format'
import { Badge } from '@/components/ui/badge'
import { levelLabel } from '../model-picker/levels'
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
  const reducedMotion =
    document.documentElement.dataset.reduceMotion === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const rows = [
    ['输入', latest?.inputTokens],
    ['输出', latest?.outputTokens],
    ['推理', latest?.reasoningTokens],
    ['缓存读取', latest?.cacheReadTokens],
    ['缓存写入', latest?.cacheWriteTokens]
  ].filter((row): row is [string, number] => typeof row[1] === 'number' && Number.isFinite(row[1]))
  const sessionRows = totals
    ? [
        ['输入', totals.inputTokens],
        ['输出', totals.outputTokens],
        ['推理', totals.reasoningTokens],
        ['缓存读取', totals.cacheReadTokens],
        ['缓存写入', totals.cacheWriteTokens]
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
            <h3>上下文窗口</h3>
            <p>
              {Math.round(usedPercent)}% 已用 · {Math.max(0, Math.round(freePercent))}% 剩余
            </p>
          </div>
          <Badge variant="outline">当前会话</Badge>
        </header>

        <div className="ctx-detail-amount">
          {formatCompactNumber(used)} / {formatCompactNumber(limit)} tok
        </div>

        <div
          className="ctx-detail-bar"
          onPointerEnter={() => vialRef.current?.pulse(0.8)}
          onPointerLeave={() => setHovered(null)}
          aria-label="上下文构成"
        >
          {compositionSegments.length > 0 ? (
            <>
              {compositionSegments.map((category) => {
                const width = compositionWindow > 0 ? (category.tokens / compositionWindow) * 100 : 0
                return (
                  <span
                    key={category.id}
                    className="ctx-detail-bar-segment"
                    data-category={category.id}
                    style={{ width: `${ready ? Math.max(category.tokens > 0 ? 0.6 : 0, Math.min(100, width)) : 0}%` }}
                    title={`${category.label} · ${formatCompactNumber(category.tokens)} tokens`}
                    data-hovered={hovered === category.id || undefined}
                    onPointerEnter={() => {
                      setHovered(category.id)
                      vialRef.current?.pulse(0.7 + Math.min(0.5, width / 50))
                    }}
                  />
                )
              })}
              {remainingPercent > 0.15 ? (
                <span
                  className="ctx-detail-bar-segment"
                  data-category="free"
                  style={{ width: `${ready ? remainingPercent : 0}%`, flex: '1 0 auto' }}
                  title={`Free · ${formatCompactNumber(remainingTokens)} tokens`}
                  data-hovered={hovered === 'free' || undefined}
                  onPointerEnter={() => {
                    setHovered('free')
                    vialRef.current?.pulse(0.35)
                  }}
                />
              ) : null}
            </>
          ) : (
            <>
              <span
                className="ctx-detail-bar-used"
                style={{ width: `${ready ? usedPercent : 0}%` }}
                title={`${formatCompactNumber(used)} tokens`}
                data-hovered={hovered === 'used' || undefined}
                onPointerEnter={() => {
                  setHovered('used')
                  vialRef.current?.pulse(1.2)
                }}
              />
              <span
                className="ctx-detail-bar-free"
                title={`${formatCompactNumber(limit !== undefined && used !== undefined ? Math.max(0, limit - used) : undefined)} tokens free`}
                data-hovered={hovered === 'free' || undefined}
                onPointerEnter={() => {
                  setHovered('free')
                  vialRef.current?.pulse(0.5)
                }}
              />
            </>
          )}
        </div>

        {composition ? (
          <section className="ctx-detail-section">
            <div className="ctx-detail-section-head">
              <span>上下文构成</span>
              <span>{composition.contextWindow ? `${formatCompactNumber(composition.contextWindow)} 窗口` : 'OMP'}</span>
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
                  <span>{category.label}</span>
                  <strong>{formatCompactNumber(category.tokens)}</strong>
                  <em>{category.percent < 0.1 ? '<0.1%' : `${category.percent.toFixed(1)}%`}</em>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <div className="ctx-detail-facts">
          <div>
            <span>当前模型</span>
            <strong>{model ? model.split('/').at(-1) : '—'}</strong>
          </div>
          <div>
            <span>思考等级</span>
            <strong>{thinking ? levelLabel(thinking) : '—'}</strong>
          </div>
        </div>

        <section className="ctx-detail-section">
          <div className="ctx-detail-section-head">
            <span>最近一轮</span>
            {latest?.totalTokens !== undefined ? (
              <span>{formatCompactNumber(latest.totalTokens)} tok</span>
            ) : null}
          </div>
          {rows.length > 0 ? (
            <div className="ctx-detail-token-grid">
              {rows.map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{formatCompactNumber(value)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="ctx-detail-empty">暂无本轮用量</p>
          )}
        </section>

        {sessionRows.length > 0 ? (
          <section className="ctx-detail-section">
            <div className="ctx-detail-section-head">
              <span>会话累计</span>
              {totals?.totalTokens !== undefined ? (
                <span>{formatCompactNumber(totals.totalTokens)} tok</span>
              ) : null}
            </div>
            <div className="ctx-detail-token-grid">
              {sessionRows.map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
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
