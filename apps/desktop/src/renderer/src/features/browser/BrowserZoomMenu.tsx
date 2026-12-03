import { ZoomIn, ZoomOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'

const ZOOM_PRESETS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const

export function BrowserZoomMenu({
  open,
  onOpenChange,
  zoom,
  presetZoom,
  disabled,
  onApply
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  zoom: number
  presetZoom: number | undefined
  disabled: boolean
  onApply: (zoom: number) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <Hint label={t('panes.browser.zoom')}>
        <span className="inline-flex">
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="xs"
              className="min-w-11 tabular-nums text-[11px]"
              aria-label={t('panes.browser.zoom')}
            >
              {Math.round(zoom * 100)}%
            </Button>
          </DropdownMenuTrigger>
        </span>
      </Hint>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={disabled} onSelect={() => onApply(zoom * 1.1)}>
            <ZoomIn />
            {t('panes.browser.zoomIn')}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={disabled} onSelect={() => onApply(zoom / 1.1)}>
            <ZoomOut />
            {t('panes.browser.zoomOut')}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={disabled} onSelect={() => onApply(1)}>
            {t('panes.browser.zoomReset')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-[10px] text-muted-foreground">{t('panes.browser.zoomPresets')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={presetZoom === undefined ? '' : String(presetZoom)}
            onValueChange={(value) => onApply(Number(value))}
          >
            {ZOOM_PRESETS.map((preset) => (
              <DropdownMenuRadioItem key={preset} value={String(preset)}>
                {Math.round(preset * 100)}%
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
