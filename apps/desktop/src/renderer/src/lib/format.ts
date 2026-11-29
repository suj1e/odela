import prettyBytes from 'pretty-bytes'

const COMPACT_NUMBER = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 1
})

/** Formats bytes using binary units (KiB, MiB, ...). */
export function formatBytes(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return '0 B'
  return prettyBytes(value, { binary: true, maximumFractionDigits: 1 })
}

/** Formats a count using the platform's compact number notation. */
export function formatCompactNumber(value: number | undefined, fallback = '—'): string {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return COMPACT_NUMBER.format(value)
}
