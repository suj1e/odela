import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PluginPreview } from '@shared/plugins'
import { FolderOpen, Loader2 } from 'lucide-react'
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

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function PluginInstallDialog({
  open,
  onOpenChange,
  onInstalled
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onInstalled: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [source, setSource] = useState('')
  const [preview, setPreview] = useState<PluginPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) return
    setSource('')
    setPreview(null)
    setBusy(false)
    setError(null)
  }, [open])

  async function discard(value: PluginPreview): Promise<void> {
    await window.odela.plugins.discardPreview(value.token).catch(() => undefined)
  }

  async function close(next: boolean): Promise<void> {
    if (!next && preview) await discard(preview)
    onOpenChange(next)
  }

  async function startPreview(): Promise<void> {
    const value = source.trim()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      setPreview(await window.odela.plugins.preview(value))
    } catch (previewError) {
      setError(message(previewError))
    } finally {
      setBusy(false)
    }
  }

  async function startLocal(): Promise<void> {
    if (busy) return
    const path = await window.odela.plugins.pickFolder()
    if (!path) return
    setBusy(true)
    setError(null)
    try {
      setPreview(await window.odela.plugins.previewLocal(path))
    } catch (previewError) {
      setError(message(previewError))
    } finally {
      setBusy(false)
    }
  }

  async function install(): Promise<void> {
    if (!preview || busy) return
    setBusy(true)
    setError(null)
    try {
      await window.odela.plugins.installPreview(preview.token)
      setPreview(null)
      onInstalled()
      await close(true)
    } catch (installError) {
      setPreview(null)
      setError(message(installError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => void close(next)}>
      <DialogContent className="gap-4 sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{t('shell.plugins.addTitle')}</DialogTitle>
          <DialogDescription>{t('shell.plugins.addDescription')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <label className="text-[11px] text-muted-foreground" htmlFor="plugin-source">
            {t('shell.plugins.sourceLabel')}
          </label>
          <div className="flex gap-2">
            <Input
              id="plugin-source"
              value={source}
              onChange={(event) => {
                setSource(event.target.value)
                if (preview) {
                  void discard(preview)
                  setPreview(null)
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void startPreview()
              }}
              placeholder={t('shell.plugins.installPlaceholder')}
              className="h-9 text-xs"
              disabled={busy}
            />
            <Button
              type="button"
              size="sm"
              className="h-9"
              disabled={busy || !source.trim()}
              onClick={() => void startPreview()}
            >
              {busy && !preview ? <Loader2 className="animate-spin" /> : null}
              {t('shell.plugins.review')}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground">{t('shell.plugins.sourceHint')}</p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            disabled={busy}
            onClick={() => void startLocal()}
          >
            <FolderOpen data-icon="inline-start" />
            {t('shell.plugins.devInstall')}
          </Button>
          {error ? (
            <span className="max-w-[60%] truncate text-[11px] text-destructive">{error}</span>
          ) : null}
        </div>

        {preview ? (
          <section className="space-y-2 rounded-md border border-border surface-control p-3">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {preview.manifest.name}
              </span>
              <Badge variant="secondary" className="h-4 text-[10px]">
                {preview.local ? t('shell.plugins.local') : preview.source.kind}
              </Badge>
              <Badge variant="secondary" className="h-4 text-[10px]">
                v{preview.manifest.version}
              </Badge>
            </div>
            {preview.manifest.description ? (
              <p className="text-[11px] leading-4 text-muted-foreground">
                {preview.manifest.description}
              </p>
            ) : null}
            <div className="space-y-1 text-[11px] text-muted-foreground">
              <div>
                {t('shell.plugins.previewId')}: {preview.manifest.id}
              </div>
              <div>
                {t('shell.plugins.previewApi')}: {preview.manifest.apiVersion}
                {preview.manifest.minAppVersion
                  ? ` · ${t('shell.plugins.previewMinApp')} ${preview.manifest.minAppVersion}`
                  : ''}
              </div>
              <div className="break-all" title={preview.source.value}>
                {t('shell.plugins.previewSource')}: {preview.source.value}
              </div>
              {preview.archiveSha256 ? (
                <div className="break-all" title={preview.archiveSha256}>
                  {t('shell.plugins.previewChecksum')}: {preview.archiveSha256}
                </div>
              ) : null}
            </div>
            <div className="flex gap-2 pt-1">
              <Button size="sm" disabled={busy} onClick={() => void install()}>
                {busy ? <Loader2 className="animate-spin" /> : null}
                {t('shell.plugins.confirmInstall')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  void discard(preview)
                  setPreview(null)
                }}
              >
                {t('shell.plugins.cancel')}
              </Button>
            </div>
          </section>
        ) : null}

        <p className="text-[10px] leading-4 text-muted-foreground">
          {t('shell.plugins.installTrust')}
        </p>
      </DialogContent>
    </Dialog>
  )
}
