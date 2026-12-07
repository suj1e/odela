import { useEffect, useState } from 'react'
import {
  Bell,
  Bot,
  MessagesSquare,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sun,
  UserRound,
  Wifi
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useTheme } from 'next-themes'
import type { ChangelogEntry, UpdaterState } from '@shared/updater'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { FontSettings } from './FontSettings'
import { AgentsSettings } from './AgentsSettings'
import { useSettings } from './SettingsContext'
import { PaletteSetting } from './PaletteSetting'
import { RemoteAccessSettings } from './RemoteAccessSettings'
import { ReleaseHistory } from './ReleaseHistory'
import { AccountsSettings } from './AccountsSettings'
import { SettingsNav, type SettingsNavItem } from './SettingsNav'
import { SettingsRow } from './SettingsRow'
import { ShortcutSetting } from './ShortcutSetting'
import { HarnessMark } from '@/features/harness/HarnessMark'
import { LANGUAGES } from '@/i18n'

export function SettingsDialog({
  open,
  onOpenChange,
  version,
  sessionId,
  authEnabled = true,
  onReplayOnboarding
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  version: string
  sessionId?: string
  authEnabled?: boolean
  onReplayOnboarding?: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  const { settings, set, reset } = useSettings()
  const [tab, setTab] = useState('general')
  const [updater, setUpdater] = useState<UpdaterState>({
    status: 'idle',
    version
  })
  const [changelog, setChangelog] = useState<ChangelogEntry[]>([])
  const [changelogLoading, setChangelogLoading] = useState(false)

  useEffect(() => {
    if (!authEnabled && tab === 'accounts') setTab('general')
  }, [authEnabled, tab])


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
      icon: Settings2
    },
    {
      value: 'agents',
      label: t('settings.nav.agents.label'),
      description: t('settings.nav.agents.description'),
      icon: Bot
    },
    {
      value: 'appearance',
      label: t('settings.nav.appearance.label'),
      description: t('settings.nav.appearance.description'),
      icon: Palette
    },
    {
      value: 'notifications',
      label: t('settings.nav.notifications.label'),
      description: t('settings.nav.notifications.description'),
      icon: Bell
    },
    {
      value: 'conversation',
      label: t('settings.nav.conversation.label'),
      description: t('settings.nav.conversation.description'),
      icon: MessagesSquare
    },
    ...(authEnabled
      ? [
          {
            value: 'accounts',
            label: t('settings.nav.accounts.label'),
            description: t('settings.nav.accounts.description'),
            icon: UserRound
          }
        ]
      : []),
    {
      value: 'remote',
      label: t('settings.nav.remote.label'),
      description: t('settings.nav.remote.description'),
      icon: Wifi
    },
    {
      value: 'updates',
      label: t('settings.nav.updates.label'),
      description: t('settings.nav.updates.description'),
      icon: RefreshCw
    }
  ]
  const activeSection = sections.find((section) => section.value === tab) ?? sections[0]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[min(660px,86vh)] max-h-[86vh] max-w-[calc(100%-2rem)] flex-col gap-[0.8px] overflow-hidden border-[0.8px] bg-canvas! p-[0.8px] sm:max-w-[min(820px,calc(100vw-2rem))]"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          const target = event.currentTarget as HTMLElement | null
          target?.querySelector<HTMLElement>('[data-settings-title]')?.focus()
        }}
      >
        <DialogHeader className="px-2 py-1 text-left">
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
          className="grid min-h-0 flex-1 grid-cols-[168px_minmax(0,1fr)] gap-[0.8px]"
        >
          <div className="min-h-0 overflow-y-auto rounded-xl border-[0.8px] border-border bg-surface p-2">
            <SettingsNav sections={sections} />
          </div>
          <div className="min-h-0 overflow-y-auto rounded-xl border-[0.8px] border-border bg-surface px-4 py-4">
            <div className="mx-auto flex w-full max-w-[640px] flex-col">
              <div className="flex flex-col gap-1 pb-5">
                <h2 className="text-base font-semibold">{activeSection?.label}</h2>
                <p className="text-sm text-muted-foreground">{activeSection?.description}</p>
              </div>
              <TabsContent value="general">
            <FieldGroup className="gap-4">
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
              <Separator />
              <SettingsRow
                title={t('settings.general.harness.title')}
                description={t('settings.general.harness.description')}
              >
                <Select
                  value={settings.harness}
                  onValueChange={(value) => {
                    if (value === 'omp' || value === 'pi') set('harness', value)
                  }}
                >
                  <SelectTrigger className="w-[190px]" aria-label={t('settings.general.harness.aria')}>
                    <HarnessMark harness={settings.harness} className="size-4 shrink-0" />
                    <span>{settings.harness === 'omp' ? 'OMP' : 'Pi'}</span>
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="omp">
                      <HarnessMark harness="omp" className="size-4 shrink-0" />
                      OMP
                    </SelectItem>
                    <SelectItem value="pi">
                      <HarnessMark harness="pi" className="size-4 shrink-0" />
                      Pi
                    </SelectItem>
                  </SelectContent>
                </Select>
              </SettingsRow>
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

          <TabsContent value="appearance">
            <FieldGroup className="gap-4">
              <SettingsRow
                title={t('settings.appearance.theme.title')}
                description={t('settings.appearance.theme.description')}
              >
                <ToggleGroup
                  type="single"
                  size="sm"
                  spacing={1}
                  value={theme ?? 'system'}
                  onValueChange={(value) => {
                    if (value === 'light' || value === 'dark' || value === 'system') setTheme(value)
                  }}
                >
                  <ToggleGroupItem
                    value="light"
                    variant="outline"
                    aria-label={t('settings.appearance.theme.light')}
                  >
                    <Sun data-icon="inline-start" />
                    {t('settings.appearance.theme.light')}
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="dark"
                    variant="outline"
                    aria-label={t('settings.appearance.theme.dark')}
                  >
                    <Moon data-icon="inline-start" />
                    {t('settings.appearance.theme.dark')}
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="system"
                    variant="outline"
                    aria-label={t('settings.appearance.theme.system')}
                  >
                    <Monitor data-icon="inline-start" />
                    {t('settings.appearance.theme.system')}
                  </ToggleGroupItem>
                </ToggleGroup>
              </SettingsRow>
              <Separator />
              <SettingsRow
                title={t('settings.appearance.palette.title')}
                description={t('settings.appearance.palette.description')}
              >
                <PaletteSetting
                  color={settings.accentColor}
                  onChange={(value) => set('accentColor', value)}
                />
              </SettingsRow>
              <Separator />
              <SettingsRow
                title={t('settings.appearance.emptySession.title')}
                description={t('settings.appearance.emptySession.description')}
              >
                <ToggleGroup
                  type="single"
                  size="sm"
                  spacing={1}
                  value={settings.emptySessionEffect}
                  onValueChange={(value) => {
                    if (value === 'skip' || value === 'ripple' || value === 'none') {
                      set('emptySessionEffect', value)
                    }
                  }}
                >
                  <ToggleGroupItem value="skip" variant="outline">
                    {t('settings.appearance.emptySession.skip')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="ripple" variant="outline">
                    {t('settings.appearance.emptySession.ripple')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="none" variant="outline">
                    {t('settings.appearance.emptySession.none')}
                  </ToggleGroupItem>
                </ToggleGroup>
              </SettingsRow>
              <Separator />
              <FontSettings settings={settings} set={set} />
            </FieldGroup>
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

          <TabsContent value="conversation">
            <FieldGroup className="gap-4">
              <SettingsRow
                title={t('settings.conversation.groupResearch.title')}
                description={t('settings.conversation.groupResearch.description')}
              >
                <Switch
                  checked={settings.groupResearch}
                  onCheckedChange={(value) => set('groupResearch', value)}
                />
              </SettingsRow>
              <Separator />
              <ShortcutSetting />
            </FieldGroup>
          </TabsContent>

          <TabsContent value="accounts">
            <AccountsSettings open={open} sessionId={sessionId} />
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
            </FieldGroup>
              </TabsContent>
            </div>
          </div>
        </Tabs>

        <div className="flex items-center justify-between gap-2 rounded-xl border-[0.8px] border-border bg-surface px-3 py-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-muted-foreground"
            onClick={reset}
          >
            <RotateCcw data-icon="inline-start" />
            {t('settings.footer.reset')}
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>
            {t('settings.footer.done')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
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
