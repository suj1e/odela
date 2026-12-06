import type { ChangelogEntry } from '@shared/updater'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/components/ui/collapsible'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'

const VISIBLE_ENTRIES = 3

export function ReleaseHistory({
  entries,
  currentVersion,
  loading,
  releaseNotes,
  availableVersion
}: {
  entries: ChangelogEntry[]
  currentVersion: string
  loading: boolean
  releaseNotes?: string
  availableVersion?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const updateNotes = releaseNotes && availableVersion ? releaseNotes : undefined
  const updateVersion = updateNotes ? availableVersion : undefined
  const history = updateVersion
    ? entries.filter((entry) => entry.version !== updateVersion)
    : entries
  const latest = history.slice(0, VISIBLE_ENTRIES)
  const older = history.slice(VISIBLE_ENTRIES)

  return (
    <section className="rounded-lg border border-border">
      <div className="flex flex-col gap-1 border-b border-border px-3.5 py-3">
        <h3 className="text-sm font-medium">{t('settings.releaseHistory.title')}</h3>
        <p className="text-xs text-muted-foreground">
          {t('settings.releaseHistory.description')}
        </p>
      </div>

      {updateNotes && updateVersion ? (
        <div className="border-b border-border bg-state-hover px-3.5 py-3">
          <p className="text-xs font-medium">
            {t('settings.releaseHistory.whatsNew', { version: updateVersion })}
          </p>
          <p className="mt-1 max-h-32 overflow-y-auto pr-1 text-xs whitespace-pre-line text-muted-foreground">
            {updateNotes
              .split(/\r?\n/)
              .map((line) =>
                line
                  .replace(/^#{1,6}\s*/, '')
                  .replace(/^[-*]\s+/, '• ')
                  .trimEnd()
              )
              .join('\n')
              .replace(/\n{3,}/g, '\n\n')}
          </p>
        </div>
      ) : null}

      {loading ? (
        <p className="px-3.5 py-3 text-xs text-muted-foreground">
          {t('settings.releaseHistory.loading')}
        </p>
      ) : latest.length === 0 ? (
        <p className="px-3.5 py-3 text-xs text-muted-foreground">
          {t('settings.releaseHistory.empty')}
        </p>
      ) : (
        <>
          <ul className="flex flex-col">
            {latest.map((entry, index) => (
              <ReleaseEntry
                key={entry.version}
                entry={entry}
                currentVersion={currentVersion}
                divided={index > 0}
              />
            ))}
          </ul>

          {older.length > 0 ? (
            <Collapsible>
              <Separator />
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="group h-auto w-full justify-between rounded-none border-0 px-3.5 py-2 text-xs text-muted-foreground"
                >
                  <span className="group-data-[state=open]:hidden">
                    {t('settings.releaseHistory.showEarlier')}
                  </span>
                  <span className="hidden group-data-[state=open]:inline">
                    {t('settings.releaseHistory.hideEarlier')}
                  </span>
                  <ChevronDown
                    data-icon="inline-end"
                    className="transition-transform group-data-[state=open]:rotate-180"
                  />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <Separator />
                <ScrollArea className="max-h-64">
                  <ul className="flex flex-col">
                    {older.map((entry, index) => (
                      <ReleaseEntry
                        key={entry.version}
                        entry={entry}
                        currentVersion={currentVersion}
                        divided={index > 0}
                      />
                    ))}
                  </ul>
                </ScrollArea>
              </CollapsibleContent>
            </Collapsible>
          ) : null}
        </>
      )}
    </section>
  )
}

function ReleaseEntry({
  entry,
  currentVersion,
  divided
}: {
  entry: ChangelogEntry
  currentVersion: string
  divided: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <li
      className={
        divided
          ? 'flex flex-col gap-1.5 border-t border-border px-3.5 py-3'
          : 'flex flex-col gap-1.5 px-3.5 py-3'
      }
    >
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <span className="truncate">{entry.version}</span>
          {entry.version === currentVersion ? (
            <Badge variant="secondary" className="shrink-0">
              {t('settings.releaseHistory.current')}
            </Badge>
          ) : null}
        </span>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {entry.date}
        </span>
      </div>
      <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground marker:text-muted-foreground/60">
        {entry.notes.map((note, index) => (
          <li key={index}>{note}</li>
        ))}
      </ul>
    </li>
  )
}
