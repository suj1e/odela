interface BlobAvatarProps {
  color: string
  seed: string
  size?: number
  className?: string
}

const BLOB_PATHS = [
  'M51 4c10 1 20 5 27 13 8 9 13 20 10 32-2 12-11 21-21 28-9 7-20 14-30 11-9-3-13-13-18-22-5-9-12-18-12-29C7 26 15 14 27 9c8-3 16-6 24-5Z',
  'M54 5c12 0 23 6 29 16 6 10 6 23 1 34-5 10-14 18-24 26-8 6-18 12-28 12-6-1-11-6-12-12-2-10 1-22-3-32C13 37 8 28 9 20 10 12 17 9 24 8 34 6 44 5 54 5Z',
  'M48 6c11-1 22 3 30 11 8 8 13 19 11 31-2 11-10 21-19 29-8 7-18 14-29 14-7 0-13-4-15-11-3-10 1-22-2-32C21 38 15 28 14 20c-1-7 4-11 10-13C32 4 40 6 48 6Z',
  'M53 4c9 0 18 3 25 9 9 8 15 19 14 31-1 13-9 25-20 33-9 7-20 13-31 12-8-1-14-6-17-13-4-11-1-23-5-34C17 32 10 24 10 16 11 8 20 5 28 4 36 4 45 4 53 4Z',
  'M49 6c14-2 28 4 36 15 8 10 12 24 7 36-4 12-16 22-29 27-12 4-27 2-37-7C16 68 10 54 12 40 15 25 27 13 41 8c3-1 5-2 8-2Z',
]

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

export function BlobAvatar({ color, seed, size = 40, className }: BlobAvatarProps) {
  const hash = hashString(seed)
  const path = BLOB_PATHS[hash % BLOB_PATHS.length]
  const rotate = (hash % 7) - 3
  const eyeTilt = ((hash >> 3) % 9) - 4
  const eyeGap = 9.2 + ((hash >> 5) % 3) * 0.6
  return (
    <span
      className={className}
      style={{ width: size, height: size, display: 'inline-flex', flex: '0 0 auto' }}
      aria-hidden
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        style={{ transform: `rotate(${rotate}deg)`, display: 'block' }}
      >
        <path d={path} fill={color} />
        <g transform={`rotate(${eyeTilt} 50 48)`}>
          <ellipse
            cx={50 - eyeGap}
            cy="46"
            rx="4.2"
            ry="8.4"
            fill="#151515"
            transform={`rotate(-12 ${50 - eyeGap} 46)`}
          />
          <ellipse
            cx={50 + eyeGap}
            cy="46"
            rx="4.2"
            ry="8.4"
            fill="#151515"
            transform={`rotate(-12 ${50 + eyeGap} 46)`}
          />
        </g>
      </svg>
    </span>
  )
}
