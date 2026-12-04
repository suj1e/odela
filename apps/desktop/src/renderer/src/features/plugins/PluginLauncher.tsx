import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Blocks, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PluginCenter } from './PluginCenter'

export function PluginLauncher(): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="h-8 w-full justify-start gap-2 rounded-lg px-2 text-[13px] font-normal text-muted-foreground hover:bg-state-hover hover:text-foreground"
        onClick={() => setOpen(true)}
      >
        <Blocks className="size-4 shrink-0" strokeWidth={1.6} />
        <span className="min-w-0 flex-1 truncate text-left">{t('shell.plugins.title')}</span>
        <ChevronRight className="size-3.5 shrink-0 opacity-60" />
      </Button>
      <PluginCenter open={open} onOpenChange={setOpen} />
    </>
  )
}
