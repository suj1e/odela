import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { InstalledPlugin } from '@shared/plugins'
import { Blocks, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BUILTIN_PLUGIN_SUMMARIES } from '@/plugins/builtins'
import { usePluginHost } from '@/plugins/PluginProvider'
import { PluginCatalogItem } from './PluginCatalogItem'
import { PluginInstallDialog } from './PluginInstallDialog'
import { PluginMark } from './PluginMark'
import { PluginRemoveDialog } from './PluginRemoveDialog'

type Filter = 'all' | 'enabled' | 'disabled'

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function PluginCatalogPage(): React.JSX.Element {
  const { t } = useTranslation()
  const { errors, listError } = usePluginHost()
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [tab, setTab] = useState('installed')
  const [installOpen, setInstallOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<InstalledPlugin | null>(null)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setPlugins(await window.odela.plugins.list())
      setError(null)
    } catch (refreshError) {
      setError(message(refreshError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    return window.odela.plugins.onChanged(() => void refresh())
  }, [refresh])

  const groups = useMemo(() => {
    const value = query.trim().toLowerCase()
    const filtered = plugins.filter((plugin) => {
      if (filter === 'enabled' && !plugin.enabled) return false
      if (filter === 'disabled' && plugin.enabled) return false
      if (!value) return true
      const searchable = [
        plugin.manifest.name,
        plugin.manifest.id,
        plugin.manifest.description ?? '',
        plugin.manifest.category ?? '',
        plugin.source.kind,
        plugin.manifest.version
      ]
        .join(' ')
        .toLowerCase()
      return searchable.includes(value)
    })
    const map = new Map<string, InstalledPlugin[]>()
    for (const plugin of filtered) {
      const category = plugin.manifest.category?.trim() || t('shell.plugins.otherCategory')
      const items = map.get(category) ?? []
      items.push(plugin)
      map.set(category, items)
    }
    return [...map.entries()].sort(([left], [right]) => {
      if (left === t('shell.plugins.otherCategory')) return 1
      if (right === t('shell.plugins.otherCategory')) return -1
      return left.localeCompare(right)
    })
  }, [filter, plugins, query, t])

  const handleInstalled = useCallback((): void => {
    void refresh()
  }, [refresh])

  async function toggle(plugin: InstalledPlugin, enabled: boolean): Promise<void> {
    if (busyId) return
    setBusyId(plugin.manifest.id)
    setError(null)
    try {
      await window.odela.plugins.setEnabled(plugin.manifest.id, enabled)
      await refresh()
    } catch (toggleError) {
      setError(message(toggleError))
    } finally {
      setBusyId(null)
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
      setError(message(actionError))
    } finally {
      setBusyId(null)
    }
  }

  async function remove(): Promise<void> {
    if (!removeTarget || removing) return
    setRemoving(true)
    setError(null)
    try {
      await window.odela.plugins.remove(removeTarget.manifest.id)
      setRemoveTarget(null)
      await refresh()
    } catch (removeError) {
      setError(message(removeError))
    } finally {
      setRemoving(false)
    }
  }

  const countLabel = t('shell.plugins.installedCount', { count: plugins.length })

  return (
    <div className="flex h-full min-h-0 flex-col ">
      <div className="mx-auto flex min-h-0 w-full max-w-[1060px] flex-1 flex-col px-8 pt-8 pb-6">
        <header className="flex items-start gap-6">
          <div className="min-w-0 flex-1">
            <h1 className="text-[25px] leading-tight font-semibold tracking-[-0.035em] text-foreground">
              {tab === 'builtin' ? t('shell.plugins.builtinViewers') : t('shell.plugins.installedTitle')}
            </h1>
            <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">
              {tab === 'builtin' ? (
                t('shell.plugins.builtinSubtitle')
              ) : (
                <>
                  {countLabel}
                  <span aria-hidden="true"> · </span>
                  {t('shell.plugins.builtinCount', { count: BUILTIN_PLUGIN_SUMMARIES.length })}
                </>
              )}
              <span aria-hidden="true"> · </span>
              <span title={t('shell.plugins.trustDescription')}>
                {t('shell.plugins.trustShort')}
              </span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {tab === 'installed' ? (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t('shell.plugins.search')}
                    aria-label={t('shell.plugins.search')}
                    className="h-8 w-[224px] pl-8 text-[11px]"
                  />
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" size="sm" className="h-8 text-[11px]">
                      {filter === 'all'
                        ? t('shell.plugins.filterAll')
                        : filter === 'enabled'
                          ? t('shell.plugins.filterEnabled')
                          : t('shell.plugins.filterDisabled')}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setFilter('all')}>
                      {t('shell.plugins.filterAll')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setFilter('enabled')}>
                      {t('shell.plugins.filterEnabled')}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setFilter('disabled')}>
                      {t('shell.plugins.filterDisabled')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : null}
            <Button type="button" size="sm" className="h-8" onClick={() => setInstallOpen(true)}>
              <Plus />
              {t('shell.plugins.add')}
            </Button>
          </div>
        </header>

        <Tabs
          value={tab}
          onValueChange={setTab}
          className="mt-5 flex min-h-0 flex-1 flex-col gap-0"
        >
          <TabsList className="h-auto w-fit justify-start gap-0.5 bg-transparent p-0">
            <TabsTrigger
              value="installed"
              className="h-7 flex-none gap-1.5 border border-transparent px-2 text-[12px] data-[state=active]:border-border data-[state=active]:bg-[var(--surface-control)] data-[state=active]:text-foreground"
            >
              {t('shell.plugins.installed')}
              <span className="text-[10px] text-muted-foreground">{plugins.length}</span>
            </TabsTrigger>
            <TabsTrigger
              value="builtin"
              className="h-7 flex-none gap-1.5 border border-transparent px-2 text-[12px] data-[state=active]:border-border data-[state=active]:bg-[var(--surface-control)] data-[state=active]:text-foreground"
            >
              {t('shell.plugins.builtin')}
              <span className="text-[10px] text-muted-foreground">{BUILTIN_PLUGIN_SUMMARIES.length}</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="installed" className="min-h-0 flex-1 overflow-y-auto pt-4">
            {error ?? listError ? (
              <p className="mb-3 text-[11px] text-destructive">{error ?? listError}</p>
            ) : null}
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 6 }).map((_, index) => (
                  <Skeleton key={index} className="h-14 w-full" />
                ))}
              </div>
            ) : groups.length === 0 ? (
              <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
                <span className="flex size-10 items-center justify-center rounded-[10px] border border-border surface-control text-muted-foreground">
                  <Blocks className="size-[18px]" />
                </span>
                <p className="mt-3 text-[13px] font-medium text-foreground">
                  {plugins.length === 0
                    ? t('shell.plugins.emptyTitle')
                    : t('shell.plugins.noMatchesTitle')}
                </p>
                <p className="mt-1 max-w-[280px] text-[11px] leading-5 text-muted-foreground">
                  {plugins.length === 0
                    ? t('shell.plugins.emptyDescription')
                    : t('shell.plugins.noMatchesDescription')}
                </p>
              </div>
            ) : (
              groups.map(([category, items]) => (
                <section key={category} className="mb-6">
                  <div className="mb-1.5 flex items-center gap-2">
                    <h2 className="text-[12px] font-semibold text-foreground">{category}</h2>
                    <span className="text-[10px] tabular-nums text-muted-foreground">
                      {items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-x-12 lg:grid-cols-2">
                    {items.map((plugin) => (
                      <PluginCatalogItem
                        key={plugin.manifest.id}
                        plugin={plugin}
                        runtimeError={errors[plugin.manifest.id]}
                        busy={busyId === plugin.manifest.id}
                        onToggle={(enabled) => void toggle(plugin, enabled)}
                        onUpdate={() => void maintain(plugin, 'update')}
                        onRollback={() => void maintain(plugin, 'rollback')}
                        onRemove={() => setRemoveTarget(plugin)}
                      />
                    ))}
                  </div>
                </section>
              ))
            )}
          </TabsContent>

          <TabsContent value="builtin" className="min-h-0 flex-1 overflow-y-auto pt-4">
            <section>
              <div className="mb-1.5 flex items-center gap-2">
                <h2 className="text-[12px] font-semibold text-foreground">
                  {t('shell.plugins.builtinViewers')}
                </h2>
                <span className="text-[10px] tabular-nums text-muted-foreground">
                  {BUILTIN_PLUGIN_SUMMARIES.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-x-12 lg:grid-cols-2">
                {BUILTIN_PLUGIN_SUMMARIES.map((plugin) => (
                  <div
                    key={plugin.id}
                    className="flex min-h-16 items-start gap-3 rounded-md px-2 py-2.5"
                  >
                    <PluginMark name={plugin.name} />
                    <div className="min-w-0 flex-1 pt-px">
                      <div className="text-[13px] font-medium text-foreground">{plugin.name}</div>
                      <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
                        {plugin.description}
                      </p>
                      <div className="mt-1 text-[9px] text-muted-foreground/80">
                        {plugin.formats}
                      </div>
                    </div>
                    <span className="pt-1 text-[9px] text-muted-foreground">
                      {t('shell.plugins.builtin')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </TabsContent>
        </Tabs>
      </div>

      <PluginInstallDialog
        open={installOpen}
        onOpenChange={setInstallOpen}
        onInstalled={handleInstalled}
      />
      <PluginRemoveDialog
        plugin={removeTarget}
        busy={removing}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null)
        }}
        onRemove={() => void remove()}
      />
    </div>
  )
}
