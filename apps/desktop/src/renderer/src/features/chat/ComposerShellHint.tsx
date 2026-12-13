import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'

export function ComposerShellHint({ excluded }: { excluded: boolean }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-2 px-2 pb-1 text-[10px] text-muted-foreground">
      <span className="font-mono">Pi bash</span>
      <Badge variant="outline" className="h-4 px-1.5 text-[9px]">
        {excluded ? t('chat.shell.excluded') : t('chat.shell.inContext')}
      </Badge>
      <span>{t('chat.shell.enterToRun')}</span>
    </div>
  )
}
