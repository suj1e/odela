import { useEffect, useState } from 'react'
import { Bell, Monitor, Moon, Palette, RefreshCw, RotateCcw, Settings2, Sun, UserRound, Wifi } from 'lucide-react'
import { useTheme } from 'next-themes'
import type { UpdaterState } from '@shared/updater'
import type { WorkspaceAuthAccount, WorkspaceAuthProvider } from '@shared/protocol'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Empty, EmptyTitle } from '@/components/ui/empty'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldSet,
  FieldTitle
} from '@/components/ui/field'
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item'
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
import {
  DEFAULT_SETTINGS,
  type DesktopSettings,
  loadSettings,
  SETTINGS_STORAGE_KEY
} from './settings'
import { applyAppearance } from './appearance'
import { FontSettings } from './FontSettings'
import { PaletteSetting } from './PaletteSetting'
import { RemoteAccessSettings } from './RemoteAccessSettings'
import { SettingsNav, type SettingsNavItem } from './SettingsNav'
import { SettingsRow } from './SettingsRow'
import { HarnessMark } from '@/features/harness/HarnessMark'
import { LANGUAGES, setLanguage } from '@/i18n'

export function SettingsDialog({
  open,
  onOpenChange,
  version,
  sessionId,
  authEnabled = true
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  version: string
  sessionId?: string
  authEnabled?: boolean
}): React.JSX.Element {
  const { theme, setTheme } = useTheme()
  const [settings, setSettings] = useState<DesktopSettings>(loadSettings)
  const [tab, setTab] = useState('general')
  const [updater, setUpdater] = useState<UpdaterState>({
    status: 'idle',
    version
  })
  const [providers, setProviders] = useState<WorkspaceAuthProvider[]>([])
  const [accounts, setAccounts] = useState<WorkspaceAuthAccount[]>([])
  const [authError, setAuthError] = useState<string | null>(null)
  const [authBusy, setAuthBusy] = useState(false)

  useEffect(() => {
    if (!authEnabled && tab === 'accounts') setTab('general')
  }, [authEnabled, tab])

  useEffect(() => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
    applyAppearance(settings)
    setLanguage(settings.language)
  }, [settings])

  async function loadAuth(): Promise<void> {
    if (!sessionId) return
    setAuthError(null)
    try {
      const [nextProviders, nextAccounts] = await Promise.all([
        window.odela.core.authProviders(sessionId),
        window.odela.core.authAccounts(sessionId)
      ])
      setProviders(nextProviders)
      setAccounts(nextAccounts)
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : '无法读取账号')
    }
  }

  useEffect(() => {
    if (!open || !authEnabled || !sessionId) return
    let active = true
    void loadAuth()
    const off = window.odela.core.onEvent((event) => {
      if (!active || event.sessionId !== sessionId || event.type !== 'ui.requested') return
      if (event.request.method === 'open_url') setAuthError('登录窗口已打开，完成后点刷新')
    })
    return () => {
      active = false
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionId, authEnabled])

  useEffect(() => {
    if (!open) return
    let active = true
    void window.odela.updater.getStatus().then((state) => {
      if (active) setUpdater(state)
    })
    const off = window.odela.updater.onStatus((state) => {
      if (active) setUpdater(state)
    })
    return () => {
      active = false
      off()
    }
  }, [open])

  function set<K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]): void {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  const sections: SettingsNavItem[] = [
    {
      value: 'general',
      label: '常规',
      description: '语言、默认 harness 与动效。',
      icon: Settings2
    },
    {
      value: 'appearance',
      label: '外观',
      description: '主题、强调色、字体与空会话效果。',
      icon: Palette
    },
    {
      value: 'alerts',
      label: '提醒',
      description: '完成与等待审批时的提醒。',
      icon: Bell
    },
    ...(authEnabled
      ? [
          {
            value: 'accounts',
            label: '账号',
            description: 'OMP 登录与已保存凭据。',
            icon: UserRound
          }
        ]
      : []),
    {
      value: 'remote',
      label: '远程访问',
      description: '手机与远程客户端连接。',
      icon: Wifi
    },
    {
      value: 'updates',
      label: '更新',
      description: '版本与更新通道。',
      icon: RefreshCw
    }
  ]
  const activeSection = sections.find((section) => section.value === tab) ?? sections[0]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[min(780px,86vh)] max-h-[86vh] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1040px,calc(100vw-2rem))]"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          const target = event.currentTarget as HTMLElement | null
          target?.querySelector<HTMLElement>('[data-settings-title]')?.focus()
        }}
      >
        <DialogHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <DialogTitle data-settings-title tabIndex={-1} className="flex items-center gap-2 outline-none focus:outline-none focus-visible:outline-none">
            <Settings2 className="size-4" />
            设置
          </DialogTitle>
          <DialogDescription>本地偏好保存在这台机器上。</DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={setTab}
          orientation="vertical"
          className="grid min-h-0 flex-1 grid-cols-[180px_minmax(0,1fr)] gap-0"
        >
          <div className="border-r border-border p-4">
            <SettingsNav sections={sections} />
          </div>
          <div className="min-h-0 overflow-y-auto px-6 py-6">
            <div className="mx-auto flex w-full max-w-[720px] flex-col">
              <div className="flex flex-col gap-1 pb-5">
                <h2 className="text-base font-semibold">{activeSection?.label}</h2>
                <p className="text-sm text-muted-foreground">{activeSection?.description}</p>
              </div>
              <TabsContent value="general">
            <FieldGroup className="gap-4">
              <SettingsRow title="界面语言" description="切换应用的显示语言。">
                <Select
                  value={settings.language}
                  onValueChange={(value) => {
                    if (value === 'zh-CN' || value === 'en') set('language', value)
                  }}
                >
                  <SelectTrigger className="w-[150px]" aria-label="界面语言">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LANGUAGES.map((language) => (
                      <SelectItem key={language.value} value={language.value}>
                        {language.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </SettingsRow>
              <Separator />
              <SettingsRow title="默认 harness" description="新会话默认使用的 agent runtime。">
                <Select
                  value={settings.harness}
                  onValueChange={(value) => {
                    if (value === 'omp' || value === 'pi') set('harness', value)
                  }}
                >
                  <SelectTrigger className="w-[190px]" aria-label="默认 harness">
                    <HarnessMark harness={settings.harness} className="size-4 shrink-0" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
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
              <Separator />
              <SettingsRow title="减少动效" description="关闭流光、弹出和过渡动画。">
                <Switch
                  checked={settings.reduceMotion}
                  onCheckedChange={(value) => set('reduceMotion', value)}
                />
              </SettingsRow>
            </FieldGroup>
          </TabsContent>

          <TabsContent value="appearance">
            <FieldGroup className="gap-4">
              <SettingsRow title="主题" description="跟随系统，或固定浅色/深色。">
                <ToggleGroup
                  type="single"
                  size="sm"
                  spacing={1}
                  value={theme ?? 'system'}
                  onValueChange={(value) => {
                    if (value === 'light' || value === 'dark' || value === 'system') setTheme(value)
                  }}
                >
                  <ToggleGroupItem value="light" variant="outline" aria-label="浅色">
                    <Sun data-icon="inline-start" />
                    浅色
                  </ToggleGroupItem>
                  <ToggleGroupItem value="dark" variant="outline" aria-label="深色">
                    <Moon data-icon="inline-start" />
                    深色
                  </ToggleGroupItem>
                  <ToggleGroupItem value="system" variant="outline" aria-label="跟随系统">
                    <Monitor data-icon="inline-start" />
                    系统
                  </ToggleGroupItem>
                </ToggleGroup>
              </SettingsRow>
              <Separator />
              <SettingsRow title="紧凑布局" description="减小 session 与文件列表的行高。">
                <Switch
                  checked={settings.compact}
                  onCheckedChange={(value) => set('compact', value)}
                />
              </SettingsRow>
              <Separator />
              <SettingsRow title="调色板" description="强调色、渐变和空会话效果会一起变化。">
                <PaletteSetting
                  color={settings.accentColor}
                  onChange={(value) => set('accentColor', value)}
                />
              </SettingsRow>
              <Separator />
              <SettingsRow title="新会话背景" description="空会话里点击空白处触发的效果。">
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
                    打水漂
                  </ToggleGroupItem>
                  <ToggleGroupItem value="ripple" variant="outline">
                    波纹
                  </ToggleGroupItem>
                  <ToggleGroupItem value="none" variant="outline">
                    无
                  </ToggleGroupItem>
                </ToggleGroup>
              </SettingsRow>
              <Separator />
              <FontSettings settings={settings} set={set} />
            </FieldGroup>
          </TabsContent>

          <TabsContent value="alerts">
            <FieldGroup className="gap-4">
              <SettingsRow title="turn 完成" description="agent 完成一轮时提醒。">
                <Switch
                  checked={settings.turnAlerts}
                  onCheckedChange={(value) => set('turnAlerts', value)}
                />
              </SettingsRow>
              <Separator />
              <SettingsRow title="等待审批" description="工具需要确认时提醒。">
                <Switch
                  checked={settings.approvalAlerts}
                  onCheckedChange={(value) => set('approvalAlerts', value)}
                />
              </SettingsRow>
            </FieldGroup>
          </TabsContent>

          <TabsContent value="accounts">
            <FieldGroup className="gap-4">
              <Field orientation="horizontal" className="items-start">
                <FieldContent>
                  <FieldTitle>OMP 账号</FieldTitle>
                  <FieldDescription>登录状态由 OMP 管理；Pi 只显示 CLI 状态。</FieldDescription>
                </FieldContent>
                <Button variant="outline" size="sm" onClick={() => void loadAuth()}>刷新</Button>
              </Field>
              {authError ? (
                <Alert variant="destructive">
                  <AlertDescription>{authError}</AlertDescription>
                </Alert>
              ) : null}
              {providers.length === 0 ? (
                <Empty className="flex-none gap-1 border-0 p-3 md:p-3">
                  <EmptyTitle className="text-xs font-normal text-muted-foreground">
                    当前 harness 没有可用的登录 provider。
                  </EmptyTitle>
                </Empty>
              ) : (
                <div className="flex flex-col gap-2">
                  {providers.map((provider) => (
                    <Item key={provider.id} variant="outline" size="sm">
                      <ItemContent>
                        <ItemTitle>{provider.name}</ItemTitle>
                        <ItemDescription>
                          {provider.authenticated ? '已登录' : provider.available ? '未登录' : '不可用'}
                        </ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={authBusy || !provider.available || !sessionId}
                          onClick={() => {
                            if (!sessionId) return
                            setAuthBusy(true)
                            setAuthError(null)
                            void window.odela.core.authLogin(sessionId, provider.id)
                              .then(() => loadAuth())
                              .catch((reason: unknown) => setAuthError(reason instanceof Error ? reason.message : '登录失败'))
                              .finally(() => setAuthBusy(false))
                          }}
                        >
                          {provider.authenticated ? '重新登录' : '登录'}
                        </Button>
                      </ItemActions>
                    </Item>
                  ))}
                </div>
              )}
              {accounts.length > 0 ? (
                <FieldSet>
                  <FieldLegend variant="label" className="text-xs text-muted-foreground">
                    已保存的凭据
                  </FieldLegend>
                  <FieldGroup className="gap-2">
                    {accounts.map((account) => (
                      <Item key={`${account.provider}-${account.credentialId}`} variant="outline" size="sm">
                        <ItemContent>
                          <ItemTitle>{account.label || account.provider}</ItemTitle>
                          <ItemDescription>{account.detail || account.type}</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={authBusy || !sessionId}
                            onClick={() => {
                              if (!sessionId) return
                              setAuthBusy(true)
                              void window.odela.core.authLogout(sessionId, account.provider, account.credentialId)
                                .then(() => loadAuth())
                                .catch((reason: unknown) => setAuthError(reason instanceof Error ? reason.message : '登出失败'))
                                .finally(() => setAuthBusy(false))
                            }}
                          >
                            移除
                          </Button>
                        </ItemActions>
                      </Item>
                    ))}
                  </FieldGroup>
                </FieldSet>
              ) : null}
            </FieldGroup>
          </TabsContent>

          <TabsContent value="remote">
            <RemoteAccessSettings />
          </TabsContent>

          <TabsContent value="updates">
            <FieldGroup className="gap-4">
              <SettingsRow title="版本" description="当前安装的桌面版本。">
                <Badge variant="outline">{version}</Badge>
              </SettingsRow>
              <Separator />
              <SettingsRow title="检查更新" description={updaterDescription(updater)}>
                <div className="flex gap-1.5">
                  {updater.status === 'available' ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void window.odela.updater.download()}
                    >
                      下载更新
                    </Button>
                  ) : null}
                  {updater.status === 'downloaded' ? (
                    <Button size="sm" onClick={() => void window.odela.updater.install()}>
                      安装并重启
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={updater.status === 'checking' || updater.status === 'downloading'}
                    onClick={() => void window.odela.updater.check()}
                  >
                    {updater.status === 'checking' ? '检查中…' : '检查更新'}
                  </Button>
                </div>
              </SettingsRow>
            </FieldGroup>
              </TabsContent>
            </div>
          </div>
        </Tabs>

        <div className="flex justify-between gap-2 border-t border-border px-6 py-3">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-muted-foreground"
            onClick={() => setSettings(DEFAULT_SETTINGS)}
          >
            <RotateCcw data-icon="inline-start" />
            恢复默认
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>
            完成
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function updaterDescription(state: UpdaterState): string {
  switch (state.status) {
    case 'checking':
      return '正在检查更新…'
    case 'available':
      return `发现 ${state.availableVersion ?? '新版本'}，可以下载。`
    case 'not-available':
      return '当前已是最新版本。'
    case 'downloading':
      return `下载中 ${Math.round(state.percent ?? 0)}%。`
    case 'downloaded':
      return '更新已下载，安装会重启应用。'
    case 'error':
      return state.error ?? '更新失败。'
    default:
      return '更新包必须使用 Developer ID 签名；当前 macOS 包为 ad-hoc 签名、未公证。'
  }
}
