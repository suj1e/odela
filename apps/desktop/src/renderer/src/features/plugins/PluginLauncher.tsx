import { useTranslation } from 'react-i18next'
import { Blocks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from 'cn'

export function PluginLauncher({
  active,
  onOpen
}: {
  active: boolean
  onOpen: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Button
      type="button"
      variant="ghost"
      aria-pressed={active}
      className={cn(
        'h-9 w-full justify-start gap-2 rounded-[10px] border-0 px-2 text-xs font-normal text-muted-foreground hover:bg-state-hover hover:text-foreground',
        active && 'bg-state-active text-foreground'
      )}
      onClick={onOpen}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        <Blocks className="size-4" strokeWidth={1.6} />
      </span>
      <span className="min-w-0 flex-1 truncate text-left">{t('shell.plugins.title')}</span>
    </Button>
  )
}
