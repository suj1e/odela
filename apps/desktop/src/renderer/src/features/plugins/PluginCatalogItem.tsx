import { useTranslation } from 'react-i18next'
import type { InstalledPlugin } from '@shared/plugins'
import { Loader2, MoreHorizontal, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { cn } from 'cn'
import { PluginMark } from './PluginMark'

export function PluginCatalogItem({
  plugin,
  runtimeError,
  busy,
  onToggle,
  onUpdate,
  onRollback,
  onRemove
}: {
  plugin: InstalledPlugin
  runtimeError?: string
  busy: boolean
  onToggle: (enabled: boolean) => void
  onUpdate: () => void
  onRollback: () => void
  onRemove: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const description = plugin.manifest.description ?? t('shell.plugins.noDescription')
  const blocked = plugin.blockedReason

  return (
    <article
      className={cn(
        'group flex min-h-16 items-start gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-state-hover',
        !plugin.enabled && 'opacity-65'
      )}
    >
      <PluginMark name={plugin.manifest.name} iconUrl={plugin.iconUrl} />
      <div className="min-w-0 flex-1 pt-px">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[13px] font-medium text-foreground">
            {plugin.manifest.name}
          </span>
          {busy ? <Loader2 className="size-3 animate-spin text-muted-foreground" /> : null}
        </div>
        <p className="mt-0.5 truncate text-[11px] leading-4 text-muted-foreground">{description}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[9px] text-muted-foreground/80">
          <span>{plugin.source.kind}</span>
          <span aria-hidden="true">·</span>
          <span>v{plugin.manifest.version}</span>
          {plugin.manifest.minAppVersion ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {t('shell.plugins.minApp')} {plugin.manifest.minAppVersion}
              </span>
            </>
          ) : null}
          {blocked ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-destructive">{blocked}</span>
            </>
          ) : null}
        </div>
        {runtimeError ? (
          <p className="mt-1 text-[10px] leading-4 text-destructive">{runtimeError}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1 pt-1">
        <Switch
          size="sm"
          checked={plugin.enabled}
          disabled={busy || !!blocked}
          aria-label={t('shell.plugins.toggle', { name: plugin.manifest.name })}
          onCheckedChange={onToggle}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={busy}
              aria-label={t('shell.plugins.actions', { name: plugin.manifest.name })}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            {plugin.source.kind !== 'local' ? (
              <DropdownMenuItem disabled={busy} onSelect={onUpdate}>
                <RefreshCw />
                {t('shell.plugins.update')}
              </DropdownMenuItem>
            ) : null}
            {plugin.rollback ? (
              <DropdownMenuItem disabled={busy} onSelect={onRollback}>
                <RotateCcw />
                {t('shell.plugins.rollback', { version: plugin.rollback.version })}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" disabled={busy} onSelect={onRemove}>
              <Trash2 />
              {t('shell.plugins.remove')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </article>
  )
}
