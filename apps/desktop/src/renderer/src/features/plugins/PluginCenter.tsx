import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { InstalledPlugin } from '@shared/plugins'
import { Blocks, FolderOpen, Loader2, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { cn } from 'cn'

const BUILTINS = [
  { name: 'Text Tab', formats: 'txt · md · code' },
  { name: 'Image Tab', formats: 'png · jpg · svg' },
  { name: 'PDF Tab', formats: 'pdf' },
  { name: 'DOCX Tab', formats: 'docx' }
]

function sourceLabel(plugin: InstalledPlugin): string {
  return plugin.source.kind
}

export function PluginCenter({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([])
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refresh(): Promise<void> {
    try {
      setPlugins(await window.odela.plugins.list())
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : String(refreshError))
    }
  }

  useEffect(() => {
    if (!open) return
    void refresh()
    return window.odela.plugins.onChanged(() => void refresh())
  }, [open])

  async function install(): Promise<void> {
    const value = source.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      await window.odela.plugins.install(value)
      setSource('')
      await refresh()
    } catch (installError) {
      setError(installError instanceof Error ? installError.message : String(installError))
    } finally {
      setBusy(false)
    }
  }

  async function installLocal(): Promise<void> {
    if (busy) return
    const path = await window.odela.plugins.pickFolder()
    if (!path) return
    setBusy(true)
    setError(null)
    try {
      await window.odela.plugins.installLocal(path)
      await refresh()
    } catch (installError) {
      setError(installError instanceof Error ? installError.message : String(installError))
    } finally {
      setBusy(false)
    }
  }

  async function toggle(plugin: InstalledPlugin, enabled: boolean): Promise<void> {
    try {
      await window.odela.plugins.setEnabled(plugin.manifest.id, enabled)
      await refresh()
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : String(toggleError))
    }
  }

  async function remove(plugin: InstalledPlugin): Promise<void> {
    try {
      await window.odela.plugins.remove(plugin.manifest.id)
      await refresh()
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : String(removeError))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(760px,90vh)] gap-4 overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Blocks className="size-4" />
            {t('shell.plugins.title')}
          </DialogTitle>
          <DialogDescription>{t('shell.plugins.description')}</DialogDescription>
        </DialogHeader>

        <div className="flex gap-2">
          <Input
            value={source}
            onChange={(event) => setSource(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void install()
            }}
            placeholder={t('shell.plugins.installPlaceholder')}
            className="h-9 text-xs"
            disabled={busy}
          />
          <Button size="sm" className="h-9" disabled={busy || !source.trim()} onClick={() => void install()}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {t('shell.plugins.install')}
          </Button>
        </div>
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" size="sm" className="h-8" disabled={busy} onClick={() => void installLocal()}>
            <FolderOpen data-icon="inline-start" />
            {t('shell.plugins.devInstall')}
          </Button>
          {error ? <span className="max-w-[60%] truncate text-[11px] text-destructive">{error}</span> : null}
        </div>

        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {t('shell.plugins.external')}
          </h3>
          {plugins.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">
              {t('shell.plugins.none')}
            </p>
          ) : (
            plugins.map((plugin) => (
              <div
                key={plugin.manifest.id}
                className={cn(
                  'flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2.5',
                  !plugin.enabled && 'opacity-60'
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{plugin.manifest.name}</span>
                    <Badge variant="secondary" className="h-4 text-[10px]">
                      {sourceLabel(plugin)}
                    </Badge>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    v{plugin.manifest.version} · {plugin.directory}
                  </div>
                </div>
                <Switch checked={plugin.enabled} onCheckedChange={(checked) => void toggle(plugin, checked)} />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('shell.plugins.remove')}
                  onClick={() => void remove(plugin)}
                >
                  <Trash2 />
                </Button>
              </div>
            ))
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {t('shell.plugins.builtin')}
          </h3>
          {BUILTINS.map((plugin) => (
            <div key={plugin.name} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
              <Blocks className="size-4 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{plugin.name}</div>
                <div className="text-[11px] text-muted-foreground">{plugin.formats}</div>
              </div>
              <Badge variant="secondary" className="h-4 text-[10px]">
                {t('shell.plugins.builtin')}
              </Badge>
            </div>
          ))}
        </section>
      </DialogContent>
    </Dialog>
  )
}
