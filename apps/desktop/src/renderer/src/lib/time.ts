const RELATIVE_TIME = new Intl.RelativeTimeFormat('en', {
  numeric: 'auto',
  style: 'narrow'
})

const UNITS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['week', 7 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
  ['second', 1000]
]

/** Returns a localized, compact relative time such as "33 min. ago". */
export function timeAgo(value: string, now = Date.now()): string {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return ''

  const difference = timestamp - now
  for (const [unit, duration] of UNITS) {
    if (Math.abs(difference) >= duration || unit === 'second') {
      return RELATIVE_TIME.format(Math.round(difference / duration), unit)
    }
  }
  return ''
}
