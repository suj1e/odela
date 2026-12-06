import { FileCode2, FileImage, FileText, FolderOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'

const TYPE_CHIPS = [
  { badge: 'PNG', labelKey: 'chat.drop.types.images' },
  { badge: 'PDF', labelKey: 'chat.drop.types.pdf' },
  { badge: 'TXT', labelKey: 'chat.drop.types.text' },
  { badge: '{ }', labelKey: 'chat.drop.types.code' }
] as const

export function ChatDropOverlay({
  sessionTitle,
  cwd,
  fileCount,
  onBrowse,
  onCancel
}: {
  sessionTitle: string
  cwd: string
  fileCount: number
  onBrowse: () => void
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <div
      className="absolute inset-0 z-30 flex flex-col items-center justify-center overflow-hidden bg-canvas px-10"
      role="region"
      aria-label={t('chat.drop.title')}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)',
          backgroundSize: '34px 34px',
          maskImage: 'radial-gradient(620px 430px at 50% 44%, black 26%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(620px 430px at 50% 44%, black 26%, transparent 78%)'
        }}
      />
      <div
        className="pointer-events-none absolute left-1/2 top-[43%] size-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-75"
        style={{
          background: 'radial-gradient(circle, var(--brand-soft) 0%, transparent 66%)'
        }}
      />

      <div className="animate-in fade-in-0 slide-in-from-bottom-2 relative z-10 flex w-full max-w-[620px] flex-col items-center rounded-3xl border border-dashed border-[var(--border-strong)] bg-surface px-10 py-9 text-center shadow-[var(--shadow-raised)] ring-1 ring-border backdrop-blur-sm duration-200">
        <div className="relative mb-6 h-28 w-40" aria-hidden="true">
          <div className="absolute top-1/2 flex h-[108px] w-[88px] -translate-y-1/2 -rotate-[10deg] flex-col gap-1.5 rounded-xl border border-border bg-surface p-2 shadow-sm" style={{ left: 'calc(50% - 78px)' }}>
            <Badge variant="secondary" className="h-4 px-1 font-mono text-[8px]">
              PDF
            </Badge>
            <span className="h-0.5 rounded-full bg-border" />
            <span className="h-0.5 w-2/3 rounded-full bg-border" />
            <FileText className="mt-auto size-3.5 text-muted-foreground" />
          </div>
          <div className="absolute left-1/2 top-1/2 z-10 flex h-[108px] w-[88px] -translate-x-1/2 -translate-y-1/2 flex-col gap-1.5 rounded-xl border border-border bg-surface p-2 shadow-md">
            <div className="h-12 rounded-md bg-[linear-gradient(145deg,var(--brand-soft),var(--surface))]" />
            <FileImage className="size-3.5 text-muted-foreground" />
          </div>
          <div className="absolute top-1/2 flex h-[108px] w-[88px] -translate-y-1/2 rotate-[9deg] flex-col gap-1.5 rounded-xl border border-border bg-surface p-2 shadow-sm" style={{ left: 'calc(50% + 6px)' }}>
            <Badge variant="secondary" className="h-4 px-1 font-mono text-[8px]">
              {'{ }'}
            </Badge>
            <span className="h-0.5 rounded-full bg-border" />
            <span className="h-0.5 w-1/2 rounded-full bg-border" />
            <FileCode2 className="mt-auto size-3.5 text-muted-foreground" />
          </div>
        </div>

        <p className="mb-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-[var(--brand-1)]" />
          <span className="max-w-[280px] truncate">{sessionTitle}</span>
          <span className="text-border">·</span>
          <span className="max-w-[240px] truncate">{cwd}</span>
        </p>

        <h2 className="text-4xl font-semibold tracking-[-0.045em]">{t('chat.drop.title')}</h2>
        <p className="mt-3 max-w-[380px] text-sm text-muted-foreground">
          {t('chat.drop.description')}
        </p>

        <div className="mt-5 flex flex-wrap justify-center gap-1.5">
          {TYPE_CHIPS.map((chip) => (
            <Badge key={chip.badge} variant="outline" className="gap-1.5 font-normal">
              <span className="font-mono text-[8px] font-bold text-[var(--brand-1)]">
                {chip.badge}
              </span>
              {t(chip.labelKey)}
            </Badge>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-2">
          <Button type="button" onClick={onBrowse}>
            <FolderOpen data-icon="inline-start" />
            {t('chat.drop.choose')}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('chat.drop.cancel')}
            <Kbd>Esc</Kbd>
          </Button>
        </div>

        {fileCount > 0 ? (
          <p className="mt-3 text-[11px] text-muted-foreground">
            {t('chat.drop.count', { count: fileCount })}
          </p>
        ) : null}
      </div>

      <p className="relative z-10 mt-4 text-[11px] text-muted-foreground">
        {t('chat.drop.release')}
      </p>
    </div>
  )
}
