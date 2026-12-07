import { useEffect, useMemo, useState } from 'react'
import { Loader2, RefreshCw, Search, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceSlashCommand } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'

function isSkill(command: WorkspaceSlashCommand): boolean {
  return command.source === 'skill' || command.name.startsWith('skill:')
}

function skillName(command: WorkspaceSlashCommand): string {
  return command.name.startsWith('skill:') ? command.name.slice('skill:'.length) : command.name
}

export function SkillsSettings({
  open,
  sessionId
}: {
  open: boolean
  sessionId?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [commands, setCommands] = useState<WorkspaceSlashCommand[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load(): Promise<void> {
    if (!sessionId) {
      setCommands([])
      return
    }
    setLoading(true)
    setError(null)
    try {
      const snapshot = await window.odela.core.snapshot(sessionId)
      setCommands(snapshot.commands ?? [])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('settings.skills.loadFailed'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open) return
    void load()
    return window.odela.core.onEvent((event) => {
      if (event.sessionId !== sessionId) return
      if (event.type === 'commands.updated') setCommands(event.commands)
    })
  }, [open, sessionId])

  const skills = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return commands
      .filter(isSkill)
      .filter(
        (command) =>
          needle.length === 0 ||
          skillName(command).toLowerCase().includes(needle) ||
          command.description?.toLowerCase().includes(needle)
      )
      .sort((left, right) => skillName(left).localeCompare(skillName(right)))
  }, [commands, query])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('settings.skills.searchPlaceholder')}
            aria-label={t('settings.skills.searchAria')}
            className="h-9 pl-8 text-xs"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={loading || !sessionId}
          onClick={() => void load()}
        >
          {loading ? (
            <Loader2 data-icon="inline-start" className="animate-spin" />
          ) : (
            <RefreshCw data-icon="inline-start" />
          )}
          {t('settings.skills.refresh')}
        </Button>
      </div>

      {error ? <p className="text-[11px] text-destructive">{error}</p> : null}

      {!sessionId ? (
        <Empty className="border-0 py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Sparkles />
            </EmptyMedia>
            <EmptyTitle>{t('settings.skills.noSession')}</EmptyTitle>
            <EmptyDescription>{t('settings.skills.noSessionDescription')}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : loading && skills.length === 0 ? (
        <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
          <Loader2 className="mr-2 size-4 animate-spin" />
          {t('settings.skills.loading')}
        </div>
      ) : skills.length === 0 ? (
        <Empty className="border-0 py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Sparkles />
            </EmptyMedia>
            <EmptyTitle>{t('settings.skills.empty')}</EmptyTitle>
            <EmptyDescription>{t('settings.skills.emptyDescription')}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ItemGroup className="gap-2">
          {skills.map((command) => (
            <Item key={command.name} variant="outline" size="sm">
              <ItemContent>
                <ItemTitle className="gap-2">
                  <span className="font-mono">{skillName(command)}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {t('settings.skills.runtime')}
                  </Badge>
                </ItemTitle>
                <ItemDescription>{command.description || t('settings.skills.noDescription')}</ItemDescription>
              </ItemContent>
            </Item>
          ))}
        </ItemGroup>
      )}
    </div>
  )
}
