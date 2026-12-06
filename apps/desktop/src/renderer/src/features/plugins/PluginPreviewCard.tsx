import { useTranslation } from 'react-i18next'
import type { PluginPreview } from '@shared/plugins'
import { Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

export function PluginPreviewCard({
  preview,
  busy,
  onInstall,
  onCancel
}: {
  preview: PluginPreview
  busy: boolean
  onInstall: () => void
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <section className="space-y-2 rounded-lg border border-border bg-surface p-3">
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
      <div className="flex gap-2">
        <Button size="sm" className="h-8" disabled={busy} onClick={onInstall}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          {t('shell.plugins.confirmInstall')}
        </Button>
        <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={onCancel}>
          {t('shell.plugins.cancel')}
        </Button>
      </div>
    </section>
  )
}
