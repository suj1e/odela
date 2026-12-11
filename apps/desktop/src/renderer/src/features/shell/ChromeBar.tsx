import type { ReactNode } from 'react'
import { cn } from 'cn'

/** One height, center line and drag contract for every shell topbar. */
export function ChromeBar({
  children,
  className
}: {
  children: ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <header
      data-slot="chrome-bar"
      className={cn(
        'flex h-11 w-full shrink-0 items-center gap-0.5 px-2 [-webkit-app-region:drag]',
        className
      )}
    >
      {children}
    </header>
  )
}
