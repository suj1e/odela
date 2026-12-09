import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ChangelogEntry } from '@shared/updater'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from 'cn'

export function ReleaseHistoryDialog({
  open,
  onOpenChange,
  currentVersion
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentVersion: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [entries, setEntries] = useState<ChangelogEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    setSelected(null)
    void window.odela.updater
      .getChangelog()
      .then((next) => {
        if (active) setEntries(next)
      })
      .catch(() => {
        if (active) setEntries([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open])

  const activeEntry =
    entries.find((entry) => entry.version === selected) ??
    entries.find((entry) => entry.version === currentVersion) ??
    entries[0] ??
    null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle>{t('settings.releaseHistory.title')}</DialogTitle>
          <DialogDescription>{t('settings.releaseHistory.description')}</DialogDescription>
        </DialogHeader>
        <div className="grid h-[420px] grid-cols-[200px_minmax(0,1fr)]">
          <ScrollArea className="border-r border-border">
            <div className="flex flex-col gap-0.5 p-2">
              {entries.map((entry) => (
                <Button
                  key={entry.version}
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-current={activeEntry?.version === entry.version ? 'true' : undefined}
                  className={cn(
                    'h-auto w-full justify-between gap-2 px-2.5 py-2 text-xs font-normal',
                    activeEntry?.version === entry.version && 'bg-state-active text-foreground'
                  )}
                  onClick={() => setSelected(entry.version)}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium">{entry.version}</span>
                    {entry.version === currentVersion ? (
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-medium">
                        {t('settings.releaseHistory.current')}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                    {entry.date}
                  </span>
                </Button>
              ))}
              {!loading && entries.length === 0 ? (
                <p className="px-2 py-3 text-xs text-muted-foreground">
                  {t('settings.releaseHistory.empty')}
                </p>
              ) : null}
            </div>
          </ScrollArea>
          <ScrollArea className="min-w-0">
            {loading ? (
              <p className="px-5 py-4 text-xs text-muted-foreground">
                {t('settings.releaseHistory.loading')}
              </p>
            ) : activeEntry ? (
              <div className="px-5 py-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold">{activeEntry.version}</h3>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {activeEntry.date}
                  </span>
                </div>
                <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-4 text-xs leading-5 text-muted-foreground marker:text-muted-foreground/60">
                  {activeEntry.notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="px-5 py-4 text-xs text-muted-foreground">
                {t('settings.releaseHistory.empty')}
              </p>
            )}
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  )
}
