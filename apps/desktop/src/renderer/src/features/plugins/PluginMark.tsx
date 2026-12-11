import { useEffect, useState } from 'react'
import { Blocks } from 'lucide-react'
import { cn } from 'cn'

export function pluginInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

export function PluginMark({
  name,
  iconUrl,
  className
}: {
  name: string
  iconUrl?: string | null
  className?: string
}): React.JSX.Element {
  const [failed, setFailed] = useState(false)

  useEffect(() => setFailed(false), [iconUrl])

  if (iconUrl && !failed) {
    return (
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[9px] border border-border surface-control',
          className
        )}
      >
        <img
          src={iconUrl}
          alt=""
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      </span>
    )
  }

  const initials = pluginInitials(name)
  return (
    <span
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-[9px] border border-border surface-control text-[10px] font-semibold tracking-[0.02em] text-muted-foreground',
        className
      )}
      aria-hidden="true"
    >
      {initials || <Blocks className="size-4" />}
    </span>
  )
}
