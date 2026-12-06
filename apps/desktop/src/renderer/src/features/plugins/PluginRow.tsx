import { useTranslation } from 'react-i18next'
import type { InstalledPlugin } from '@shared/plugins'
import { Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from 'cn'

interface PluginRowProps {
  plugin: InstalledPlugin
  runtimeError?: string
  busy: boolean
  onToggle: (enabled: boolean) => void
  onRemove: () => void
  onUpdate: () => void
  onRollback: () => void
}

function shortHash(value: string | null): string | null {
  return value ? `${value.slice(0, 12)}…` : null
}

export function PluginRow({
  plugin,
  runtimeError,
  busy,
  onToggle,
  onRemove,
  onUpdate,
  onRollback
}: PluginRowProps): React.JSX.Element {
  const { t } = useTranslation()
  const hash = shortHash(plugin.archiveSha256)
  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-surface px-3 py-2.5',
        !plugin.enabled && 'opacity-60'
      )}
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{plugin.manifest.name}</span>
            <Badge variant="secondary" className="h-4 text-[10px]">
              {plugin.source.kind}
            </Badge>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
            v{plugin.manifest.version} · {plugin.directory}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
            {plugin.manifest.minAppVersion ? (
              <span>
                {t('shell.plugins.minApp')} {plugin.manifest.minAppVersion}
              </span>
            ) : null}
            {hash ? <span title={plugin.archiveSha256 ?? ''}>sha256 {hash}</span> : null}
          </div>
          {runtimeError ? <div className="mt-1 text-[11px] text-destructive">{runtimeError}</div> : null}
          {plugin.blockedReason ? (
            <div className="mt-1 text-[11px] text-destructive">{plugin.blockedReason}</div>
          ) : null}
        </div>
        <Switch
          checked={plugin.enabled}
          disabled={!!plugin.blockedReason}
          onCheckedChange={onToggle}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('shell.plugins.remove')}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
      {plugin.source.kind !== 'local' || plugin.rollback ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {plugin.source.kind !== 'local' ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              disabled={busy}
              onClick={onUpdate}
            >
              {t('shell.plugins.update')}
            </Button>
          ) : null}
          {plugin.rollback ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              disabled={busy}
              onClick={onRollback}
            >
              {t('shell.plugins.rollback', { version: plugin.rollback.version })}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
