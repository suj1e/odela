import type { ComponentProps, ReactElement, ReactNode } from 'react'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'

/** Product-wide hover hint: the rounded, light tooltip from the sidebar. */
export function Hint({
  label,
  side = 'top',
  align = 'center',
  sideOffset = 6,
  children
}: {
  label?: ReactNode
  side?: ComponentProps<typeof TooltipContent>['side']
  align?: ComponentProps<typeof TooltipContent>['align']
  sideOffset?: number
  children: ReactElement
}): React.JSX.Element {
  if (label === undefined || label === null || label === '') return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        className="rounded-3xl px-4 py-1.5 text-xs font-medium shadow-lg"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
