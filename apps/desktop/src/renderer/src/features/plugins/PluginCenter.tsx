import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { InstalledPlugin, PluginPreview } from '@shared/plugins'
import { Blocks, FolderOpen, Loader2, ShieldAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import { BUILTIN_PLUGIN_SUMMARIES } from '@/plugins/builtins'
import { usePluginHost } from '@/plugins/PluginProvider'
import { PluginPreviewCard } from './PluginPreviewCard'
import { PluginRow } from './PluginRow'

export function PluginCenter({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const { errors, listError } = usePluginHost()
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([])
  const [source, setSource] = useState('')
  const [preview, setPreview] = useState<PluginPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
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

  function fail(value: unknown): void {
    setError(value instanceof Error ? value.message : String(value))
  }

  async function startPreview(): Promise<void> {
    const value = source.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      setPreview(await window.odela.plugins.preview(value))
    } catch (previewError) {
      fail(previewError)
    } finally {
      setBusy(false)
    }
  }

  async function startLocalPreview(): Promise<void> {
    if (busy) return
    const path = await window.odela.plugins.pickFolder()
    if (!path) return
    setBusy(true)
    setError(null)
    try {
      setPreview(await window.odela.plugins.previewLocal(path))
    } catch (previewError) {
      fail(previewError)
    } finally {
      setBusy(false)
    }
  }

  async function cancelPreview(): Promise<void> {
    if (!preview) return
    const token = preview.token
    setPreview(null)
    await window.odela.plugins.discardPreview(token).catch(() => undefined)
  }

  async function confirmInstall(): Promise<void> {
    if (!preview || busy) return
    const token = preview.token
    setBusy(true)
    setError(null)
    try {
      await window.odela.plugins.installPreview(token)
      setPreview(null)
      setSource('')
      await refresh()
    } catch (installError) {
      setPreview(null)
      fail(installError)
    } finally {
      setBusy(false)
    }
  }

  async function maintain(plugin: InstalledPlugin, action: 'update' | 'rollback'): Promise<void> {
    if (busyId) return
    setBusyId(plugin.manifest.id)
    setError(null)
    try {
      await window.odela.plugins[action](plugin.manifest.id)
      await refresh()
    } catch (actionError) {
      fail(actionError)
    } finally {
      setBusyId(null)
    }
  }

  async function toggle(plugin: InstalledPlugin, enabled: boolean): Promise<void> {
    try {
      await window.odela.plugins.setEnabled(plugin.manifest.id, enabled)
      await refresh()
    } catch (toggleError) {
      fail(toggleError)
    }
  }

  async function remove(plugin: InstalledPlugin): Promise<void> {
    try {
      await window.odela.plugins.remove(plugin.manifest.id)
      await refresh()
    } catch (removeError) {
      fail(removeError)
    }
  }

  function handleOpenChange(next: boolean): void {
    if (!next && preview) {
      void window.odela.plugins.discardPreview(preview.token).catch(() => undefined)
      setPreview(null)
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[min(760px,90vh)] gap-4 overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Blocks className="size-4" />
            {t('shell.plugins.title')}
          </DialogTitle>
          <DialogDescription>{t('shell.plugins.description')}</DialogDescription>
        </DialogHeader>

        <Alert>
          <ShieldAlert />
          <AlertTitle>{t('shell.plugins.trustTitle')}</AlertTitle>
          <AlertDescription>{t('shell.plugins.trustDescription')}</AlertDescription>
        </Alert>

        {listError ? <p className="text-[11px] text-destructive">{listError}</p> : null}

        {preview ? (
          <PluginPreviewCard
            preview={preview}
            busy={busy}
            onInstall={() => void confirmInstall()}
            onCancel={() => void cancelPreview()}
          />
        ) : (
          <>
            <div className="flex gap-2">
              <Input
                value={source}
                onChange={(event) => setSource(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void startPreview()
                }}
                placeholder={t('shell.plugins.installPlaceholder')}
                className="h-9 text-xs"
                disabled={busy}
              />
              <Button
                size="sm"
                className="h-9"
                disabled={busy || !source.trim()}
                onClick={() => void startPreview()}
              >
                {busy ? <Loader2 className="animate-spin" /> : null}
                {t('shell.plugins.install')}
              </Button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                disabled={busy}
                onClick={() => void startLocalPreview()}
              >
                <FolderOpen data-icon="inline-start" />
                {t('shell.plugins.devInstall')}
              </Button>
              {error ? (
                <span className="max-w-[60%] truncate text-[11px] text-destructive">{error}</span>
              ) : null}
            </div>
          </>
        )}

        {error && preview ? <p className="text-[11px] text-destructive">{error}</p> : null}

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
              <PluginRow
                key={plugin.manifest.id}
                plugin={plugin}
                runtimeError={errors[plugin.manifest.id]}
                busy={busyId === plugin.manifest.id}
                onToggle={(enabled) => void toggle(plugin, enabled)}
                onRemove={() => void remove(plugin)}
                onUpdate={() => void maintain(plugin, 'update')}
                onRollback={() => void maintain(plugin, 'rollback')}
              />
            ))
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {t('shell.plugins.builtin')}
          </h3>
          {BUILTIN_PLUGIN_SUMMARIES.map((plugin) => {
            const runtimeError = errors[plugin.id]
            return (
              <div
                key={plugin.id}
                className="flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2.5"
              >
                <Blocks className="size-4 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{plugin.name}</div>
                  <div className="text-[11px] text-muted-foreground">{plugin.formats}</div>
                  {runtimeError ? (
                    <div className="mt-1 text-[11px] text-destructive">{runtimeError}</div>
                  ) : null}
                </div>
                <Badge variant="secondary" className="h-4 text-[10px]">
                  {t('shell.plugins.builtin')}
                </Badge>
              </div>
            )
          })}
        </section>
      </DialogContent>
    </Dialog>
  )
}
