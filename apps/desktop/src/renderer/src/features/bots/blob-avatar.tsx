/** 产品 blob 头像（非 UI primitive）：颜色来自 Bot，图案来自契约 avatar（blob-0..4）；
 *  legacy 缺省按契约 FNV-1a(id) 派生，seed 仅影响旋转/眼睛微调。 */
export const BLOB_PATHS = [
  'M51 4c10 1 20 5 27 13 8 9 13 20 10 32-2 12-11 21-21 28-9 7-20 14-30 11-9-3-13-13-18-22-5-9-12-18-12-29C7 26 15 14 27 9c8-3 16-6 24-5Z',
  'M54 5c12 0 23 6 29 16 6 10 6 23 1 34-5 10-14 18-24 26-8 6-18 12-28 12-6-1-11-6-12-12-2-10 1-22-3-32C13 37 8 28 9 20 10 12 17 9 24 8 34 6 44 5 54 5Z',
  'M48 6c11-1 22 3 30 11 8 8 13 19 11 31-2 11-10 21-19 29-8 7-18 14-29 14-7 0-13-4-15-11-3-10 1-22-2-32C21 38 15 28 14 20c-1-7 4-11 10-13C32 4 40 6 48 6Z',
  'M53 4c9 0 18 3 25 9 9 8 15 19 14 31-1 13-9 25-20 33-9 7-20 13-31 12-8-1-14-6-17-13-4-11-1-23-5-34C17 32 10 24 10 16 11 8 20 5 28 4 36 4 45 4 53 4Z',
  'M49 6c14-2 28 4 36 15 8 10 12 24 7 36-4 12-16 22-29 27-12 4-27 2-37-7C16 68 10 54 12 40 15 25 27 13 41 8c3-1 5-2 8-2Z',
]

export const AVATAR_OPTIONS = [
  { id: 'blob-0', label: '图案 1' },
  { id: 'blob-1', label: '图案 2' },
  { id: 'blob-2', label: '图案 3' },
  { id: 'blob-3', label: '图案 4' },
  { id: 'blob-4', label: '图案 5' },
] as const

export type AvatarValue = (typeof AVATAR_OPTIONS)[number]['id']

function fnv1aBytes(input: string): number {
  const bytes = new TextEncoder().encode(input)
  let hash = 2166136261
  for (const byte of bytes) {
    hash ^= byte
    hash = Math.imul(hash, 16777619)
  }
  return hash
}

/** 与契约 §3.4 对齐：对 UTF-8 id 做 FNV-1a 32-bit，Math.abs(int32) % 5 → blob-N。 */
export function deriveAvatar(id: string): AvatarValue {
  const hash = fnv1aBytes(id)
  const index = Math.abs(hash) % BLOB_PATHS.length
  return `blob-${index}` as AvatarValue
}

export function resolveAvatar(avatar: string | undefined, seed: string): AvatarValue {
  if (avatar && AVATAR_OPTIONS.some((option) => option.id === avatar)) return avatar as AvatarValue
  return deriveAvatar(seed)
}

export function avatarShapeIndex(avatar: string | undefined, seed: string): number {
  const resolved = resolveAvatar(avatar, seed)
  return AVATAR_OPTIONS.findIndex((option) => option.id === resolved)
}

interface BlobAvatarProps {
  color: string
  seed: string
  avatar?: string
  className?: string
}

export function BlobAvatar({ color, seed, avatar, className }: BlobAvatarProps) {
  const hash = Math.abs(fnv1aBytes(seed))
  const shapeIndex = avatarShapeIndex(avatar, seed)
  const path = BLOB_PATHS[shapeIndex >= 0 ? shapeIndex : 0]
  const rotate = (hash % 7) - 3
  const eyeTilt = ((hash >> 3) % 9) - 4
  const eyeGap = 9.2 + ((hash >> 5) % 3) * 0.6
  return (
    <span data-blob-avatar className={className ?? 'size-9'} aria-hidden="true">
      <svg viewBox="0 0 100 100" className="block size-full" style={{ transform: `rotate(${rotate}deg)` }}>
        <path d={path} fill={color} />
        <g transform={`rotate(${eyeTilt} 50 48)`}>
          <ellipse cx={50 - eyeGap} cy="46" rx="4.2" ry="8.4" fill="#151515" transform={`rotate(-12 ${50 - eyeGap} 46)`} />
          <ellipse cx={50 + eyeGap} cy="46" rx="4.2" ry="8.4" fill="#151515" transform={`rotate(-12 ${50 + eyeGap} 46)`} />
        </g>
      </svg>
    </span>
  )
}
