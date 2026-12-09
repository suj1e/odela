import { useEffect, useState } from 'react'
import {
  Bell,
  Bot,
  Keyboard,
  Palette,
  RefreshCw,
  RotateCcw,
  Settings2,
  Wifi
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type { ChangelogEntry, UpdaterState } from '@shared/updater'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { FieldGroup } from '@/components/ui/field'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { toast } from 'sonner'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { AgentsSettings } from './AgentsSettings'
import { AppearanceSettings } from './AppearanceSettings'
import { useSettings } from './SettingsContext'
import { useSettingsDialogSize } from './useSettingsDialogSize'
import { SettingsResizeHandle } from './SettingsResizeHandle'
import { RemoteAccessSettings } from './RemoteAccessSettings'
import { ReleaseHistory } from './ReleaseHistory'
import { SettingsNav, type SettingsNavItem } from './SettingsNav'
import { SettingsRow } from './SettingsRow'
import { ShortcutsSettings } from './ShortcutsSettings'

import { LANGUAGES } from '@/i18n'

export function SettingsDialog({
  open,
  onOpenChange,
  version,
  onReplayOnboarding
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  version: string
  onReplayOnboarding?: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const { settings, set, reset } = useSettings()
  const { size, center, startResize, reset: resetSize, resizeByKey } = useSettingsDialogSize(open)
  const [tab, setTab] = useState('general')
  const [resetOpen, setResetOpen] = useState(false)
  const [updater, setUpdater] = useState<UpdaterState>({
    status: 'idle',
    version
  })
  const [changelog, setChangelog] = useState<ChangelogEntry[]>([])
  const [changelogLoading, setChangelogLoading] = useState(false)

  useEffect(() => {
  }, [tab])


  useEffect(() => {
    if (!open) return
    let active = true
    void window.odela.updater.getStatus().then((state) => {
      if (active) setUpdater(state)
    })
    setChangelogLoading(true)
    void window.odela.updater
      .getChangelog()
      .then((entries) => {
        if (active) setChangelog(entries)
      })
      .catch(() => {
        if (active) setChangelog([])
      })
      .finally(() => {
        if (active) setChangelogLoading(false)
      })
    const off = window.odela.updater.onStatus((state) => {
      if (active) setUpdater(state)
    })
    return () => {
      active = false
      off()
    }
  }, [open])


  const sections: SettingsNavItem[] = [
    {
      value: 'general',
      label: t('settings.nav.general.label'),
      description: t('settings.nav.general.description'),
      icon: Settings2,
      group: 'application'
    },
    {
      value: 'appearance',
      label: t('settings.nav.appearance.label'),
      description: t('settings.nav.appearance.description'),
      icon: Palette,
      group: 'application'
    },
    {
      value: 'notifications',
      label: t('settings.nav.notifications.label'),
      description: t('settings.nav.notifications.description'),
      icon: Bell,
      group: 'application'
    },
    {
      value: 'shortcuts',
      label: t('settings.nav.shortcuts.label'),
      description: t('settings.nav.shortcuts.description'),
      icon: Keyboard,
      group: 'application'
    },
    {
      value: 'agents',
      label: t('settings.nav.agents.label'),
      description: t('settings.nav.agents.description'),
      icon: Bot,
      group: 'agent'
    },
    {
      value: 'remote',
      label: t('settings.nav.remote.label'),
      description: t('settings.nav.remote.description'),
      icon: Wifi,
      group: 'system'
    },
    {
      value: 'updates',
      label: t('settings.nav.updates.label'),
      description: t('settings.nav.updates.description'),
      icon: RefreshCw,
      group: 'system'
    }
  ]
  const activeSection = sections.find((section) => section.value === tab) ?? sections[0]

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface p-0"
        style={{
          width: size.width,
          height: size.height,
          maxWidth: 'calc(100vw - 32px)',
          maxHeight: 'calc(100vh - 32px)',
          ...(center ? { left: center.x, top: center.y } : {})
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          const target = event.currentTarget as HTMLElement | null
          target?.querySelector<HTMLElement>('[data-settings-title]')?.focus()
        }}
      >
        <DialogHeader className="border-b border-border px-6 py-4 text-left">
          <DialogTitle data-settings-title tabIndex={-1} className="flex items-center gap-2 outline-none focus:outline-none focus-visible:outline-none">
            <Settings2 className="size-4" />
            {t('settings.dialog.title')}
          </DialogTitle>
          <DialogDescription>{t('settings.dialog.description')}</DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={setTab}
          orientation="vertical"
          className="grid min-h-0 flex-1 grid-cols-[184px_minmax(0,1fr)] gap-0"
        >
          <div className="min-h-0 overflow-y-auto border-r border-border p-2">
            <SettingsNav sections={sections} />
          </div>
          <div className="min-h-0 overflow-y-auto px-6 py-5">
            <div className="mx-auto flex h-full w-full max-w-[720px] flex-col gap-6">
              <div className="flex flex-col gap-1 pb-5">
                <h2 className="text-base font-semibold">{activeSection?.label}</h2>
                <p className="text-sm text-muted-foreground">{activeSection?.description}</p>
              </div>
              <TabsContent value="general" className="flex h-full flex-col">
                <div className="flex h-full flex-col gap-6">
                  <SettingsRow
                    title={t('settings.general.language.title')}
                    description={t('settings.general.language.description')}
                  >
                    <Select
                      value={settings.language}
                      onValueChange={(value) => {
                        if (value === 'zh-CN' || value === 'en') set('language', value)
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        className="w-[132px]"
                        aria-label={t('settings.general.language.aria')}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper">
                        {LANGUAGES.map((language) => (
                          <SelectItem key={language.value} value={language.value}>
                            {language.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </SettingsRow>

                  <section className="mt-auto border-t border-border pt-5">
                    <h3 className="text-sm font-semibold text-foreground">
                      {t('settings.reset.section')}
                    </h3>
                    <p className="mt-1 max-w-[520px] text-xs leading-5 text-muted-foreground">
                      {t('settings.reset.sectionDescription')}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3 gap-1.5 text-destructive"
                      onClick={() => setResetOpen(true)}
                    >
                      <RotateCcw data-icon="inline-start" />
                      {t('settings.reset.button')}
                    </Button>
                  </section>
                </div>
              </TabsContent>

          <TabsContent value="appearance">
            <AppearanceSettings />
          </TabsContent>

          <TabsContent value="agents">
            <AgentsSettings open={open && tab === 'agents'} />
          </TabsContent>

          <TabsContent value="notifications">
            <FieldGroup className="gap-4">
              <SettingsRow
                title={t('settings.notifications.turn.title')}
                description={t('settings.notifications.turn.description')}
              >
                <Switch
                  checked={settings.turnAlerts}
                  onCheckedChange={(value) => set('turnAlerts', value)}
                />
              </SettingsRow>
              <Separator />
              <SettingsRow
                title={t('settings.notifications.approval.title')}
                description={t('settings.notifications.approval.description')}
              >
                <Switch
                  checked={settings.approvalAlerts}
                  onCheckedChange={(value) => set('approvalAlerts', value)}
                />
              </SettingsRow>
            </FieldGroup>
          </TabsContent>

          <TabsContent value="shortcuts">
            <ShortcutsSettings />
          </TabsContent>

          <TabsContent value="remote">
            <RemoteAccessSettings />
          </TabsContent>

          <TabsContent value="updates">
            <FieldGroup className="gap-4">
              <SettingsRow
                title={t('settings.updates.version.title')}
                description={t('settings.updates.version.description')}
              >
                <Badge variant="outline" className="select-text">{version}</Badge>
              </SettingsRow>
              <Separator />
              <SettingsRow
                title={t('settings.updates.check.title')}
                description={updaterDescription(updater, t)}
              >
                <div className="flex gap-1.5">
                  {updater.status === 'available' ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void window.odela.updater.download()}
                    >
                      {t('settings.updates.download')}
                    </Button>
                  ) : null}
                  {updater.status === 'downloaded' ? (
                    <Button size="sm" onClick={() => void window.odela.updater.install()}>
                      {t('settings.updates.install')}
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={updater.status === 'checking' || updater.status === 'downloading'}
                    onClick={() => void window.odela.updater.check()}
                  >
                    {updater.status === 'checking'
                      ? t('settings.updates.check.checking')
                      : t('settings.updates.check.button')}
                  </Button>
                </div>
              </SettingsRow>
              <Separator />
              <ReleaseHistory
                entries={changelog}
                currentVersion={version}
                loading={changelogLoading}
                releaseNotes={updater.releaseNotes}
                availableVersion={updater.availableVersion}
              />
              {onReplayOnboarding ? (
                <>
                  <Separator />
                  <SettingsRow
                    title={t('settings.general.onboarding.title')}
                    description={t('settings.general.onboarding.description')}
                  >
                    <Button variant="outline" size="sm" onClick={onReplayOnboarding}>
                      {t('settings.general.onboarding.button')}
                    </Button>
                  </SettingsRow>
                </>
              ) : null}
            </FieldGroup>
              </TabsContent>
            </div>
          </div>
        </Tabs>

        <div className="flex items-center justify-end border-t border-border px-6 py-3 pe-10">
          <Button size="sm" onClick={() => onOpenChange(false)}>
            {t('settings.footer.done')}
          </Button>
        </div>
        <SettingsResizeHandle
          onPointerDown={startResize}
          onDoubleClick={resetSize}
          onKeyDown={resizeByKey}
        />
      </DialogContent>
      </Dialog>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('settings.reset.confirmTitle')}</DialogTitle>
            <DialogDescription>{t('settings.reset.confirmDescription')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetOpen(false)}>
              {t('settings.reset.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                void reset().then(() => {
                  setResetOpen(false)
                  toast.success(t('settings.reset.success'))
                })
              }}
            >
              {t('settings.reset.confirmButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function updaterDescription(state: UpdaterState, t: TFunction): string {
  switch (state.status) {
    case 'checking':
      return t('settings.updater.checking')
    case 'available':
      return t('settings.updater.available', {
        version: state.availableVersion ?? t('settings.updater.availableFallback')
      })
    case 'not-available':
      return t('settings.updater.latest')
    case 'downloading':
      return t('settings.updater.downloading', { percent: Math.round(state.percent ?? 0) })
    case 'downloaded':
      return t('settings.updater.downloaded')
    case 'error':
      return state.error ?? t('settings.updater.error')
    default:
      return t('settings.updater.note')
  }
}
