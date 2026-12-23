import { CheckIcon } from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { BOT_PALETTE } from '@shared/defaults'
import { AVATAR_OPTIONS, BlobAvatar, type AvatarValue } from './blob-avatar'

export function ColorSwatches({
  value,
  onChange,
  disabled,
  labelledBy,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  labelledBy: string
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next)
      }}
      aria-labelledby={labelledBy}
      spacing={2}
      className="flex-wrap"
    >
      {BOT_PALETTE.map((entry) => (
        <ToggleGroupItem
          key={entry.value}
          value={entry.value}
          aria-label={`选择颜色：${entry.label}`}
          style={{ backgroundColor: entry.value }}
          disabled={disabled}
          className="size-7 min-w-7 rounded-full border-2 border-transparent p-0 data-[state=on]:border-foreground/80"
        >
          {entry.value === value ? (
            <CheckIcon className="text-background" aria-hidden="true" />
          ) : null}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

export function AvatarPatterns({
  color,
  value,
  onChange,
  disabled,
  labelledBy,
}: {
  color: string
  value: AvatarValue | undefined
  onChange: (value: AvatarValue) => void
  disabled?: boolean
  labelledBy: string
}) {
  return (
    <ToggleGroup
      type="single"
      value={value ?? ''}
      onValueChange={(next) => {
        if (next) onChange(next as AvatarValue)
      }}
      aria-labelledby={labelledBy}
      spacing={2}
      className="flex-wrap"
    >
      {AVATAR_OPTIONS.map((option) => (
        <ToggleGroupItem
          key={option.id}
          value={option.id}
          aria-label={`选择头像图案：${option.label}`}
          disabled={disabled}
          className="size-9 min-w-9 rounded-lg border-2 border-transparent p-1.5 data-[state=on]:border-foreground/80"
        >
          <BlobAvatar
            color={color || '#3ecf9a'}
            avatar={option.id}
            seed={`preview-${option.id}`}
            className="size-6"
          />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
