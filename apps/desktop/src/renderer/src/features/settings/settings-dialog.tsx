import { CircleAlertIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '@/components/ui/field'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import type { DesktopCapabilities, DesktopInfo } from '@shared/bridge'
import type { HerdrIntegrationStatus } from '@shared/herdr'
import type { DaemonConfig } from '@shared/protocol'
import type { Preferences, PreferencesPatch } from '@shared/preferences'
import type { UpdaterState } from '@shared/updater'
import { SettingsPreferencesSection } from './settings-preferences-section'
import { SettingsUpdateSection } from './settings-update-section'

interface SettingsDialogProps {
  open: boolean
  config: DaemonConfig | null
  configLoading: boolean
  configError: string | null
  preferences: Preferences | null
  preferencesLoading: boolean
  preferencesError: string | null
  capabilities: DesktopCapabilities | null
  herdrStatus: HerdrIntegrationStatus | null
  updater: UpdaterState | null
  onOpenChange: (open: boolean) => void
  onLoadConfig: (force?: boolean) => Promise<void>
  onLoadPreferences: () => Promise<void>
  onLoadCapabilities: () => Promise<void>
  onLoadUpdaterState: () => Promise<void>
  onUpdatePreferences: (patch: PreferencesPatch) => Promise<Preferences>
  onUpdaterCheck: () => Promise<UpdaterState>
  onUpdaterDownload: () => Promise<UpdaterState>
  onUpdaterInstall: () => Promise<void>
  onUpdaterOpenDownloadPage: () => Promise<void>
  onOpenNotificationSettings: () => Promise<void>
  desktopInfo: () => Promise<DesktopInfo>
}

export function SettingsDialog({
  open,
  config,
  configLoading,
  configError,
  preferences,
  preferencesLoading,
  preferencesError,
  capabilities,
  herdrStatus,
  updater,
  onOpenChange,
  onLoadConfig,
  onLoadPreferences,
  onLoadCapabilities,
  onLoadUpdaterState,
  onUpdatePreferences,
  onUpdaterCheck,
  onUpdaterDownload,
  onUpdaterInstall,
  onUpdaterOpenDownloadPage,
  onOpenNotificationSettings,
  desktopInfo,
}: SettingsDialogProps) {
  const [info, setInfo] = useState<DesktopInfo | null>(null)
  const [infoError, setInfoError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    void onLoadConfig(false)
    if (!preferences) void onLoadPreferences()
    void onLoadCapabilities()
    void onLoadUpdaterState()
    desktopInfo()
      .then((next) => {
        if (active) setInfo(next)
      })
      .catch(() => {
        if (active) setInfoError('无法读取版本信息')
      })
    return () => {
      active = false
    }
    // 仅在打开设置弹窗时拉取一次主进程/daemon 状态；回调由 App 稳定传入。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription className="sr-only">
            查看默认 Agent、连接配置、桌面偏好、更新与版本信息。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <FieldSet>
            <FieldLegend variant="label">通用</FieldLegend>
            {config ? (
              <FieldGroup>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>默认 Agent</FieldTitle>
                    <FieldDescription>每个新 Bot 的默认 agent</FieldDescription>
                  </FieldContent>
                  <Badge
                    variant="secondary"
                    className="max-w-[55%] truncate font-mono font-normal"
                    title={config.default_agent}
                  >
                    {config.default_agent}
                  </Badge>
                </Field>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>工作空间路径</FieldTitle>
                    <FieldDescription>每个 Bot 的目录位于此路径下</FieldDescription>
                  </FieldContent>
                  <Badge
                    variant="secondary"
                    className="max-w-[46%] truncate font-mono font-normal"
                    title={config.workspace_root}
                  >
                    {config.workspace_root}
                  </Badge>
                </Field>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>数据目录</FieldTitle>
                    <FieldDescription>Bot 记录与消息的存放位置</FieldDescription>
                  </FieldContent>
                  <Badge
                    variant="secondary"
                    className="max-w-[55%] truncate font-mono font-normal"
                    title={config.data_dir}
                  >
                    {config.data_dir}
                  </Badge>
                </Field>
              </FieldGroup>
            ) : configLoading ? (
              <div className="flex flex-col gap-3" aria-hidden="true">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <Alert variant="destructive">
                <CircleAlertIcon aria-hidden="true" />
                <AlertTitle>无法读取设置</AlertTitle>
                <AlertDescription>{configError ?? '请稍后重试。'}</AlertDescription>
                <AlertAction>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={configLoading}
                    onClick={() => void onLoadConfig(true)}
                  >
                    {configLoading ? <Spinner aria-label="正在读取设置" /> : null}
                    重试
                  </Button>
                </AlertAction>
              </Alert>
            )}
            {config && configError ? (
              <Alert variant="destructive">
                <CircleAlertIcon aria-hidden="true" />
                <AlertDescription>{configError}</AlertDescription>
                <AlertAction>
                  <Button type="button" variant="outline" size="xs" onClick={() => void onLoadConfig(true)}>
                    重试
                  </Button>
                </AlertAction>
              </Alert>
            ) : null}
          </FieldSet>

          <Separator />

          <SettingsPreferencesSection
            preferences={preferences}
            loading={preferencesLoading}
            error={preferencesError}
            capabilities={capabilities}
            herdrStatus={herdrStatus}
            platform={info?.platform ?? ''}
            onUpdate={onUpdatePreferences}
            onRetry={() => void onLoadPreferences()}
            onOpenNotificationSettings={onOpenNotificationSettings}
          />

          <Separator />

          <SettingsUpdateSection
            updater={updater}
            platform={info?.platform ?? ''}
            autoCheckUpdates={preferences?.autoCheckUpdates ?? false}
            preferencesReady={preferences !== null}
            onUpdatePreferences={onUpdatePreferences}
            onCheck={onUpdaterCheck}
            onDownload={onUpdaterDownload}
            onInstall={onUpdaterInstall}
            onOpenDownloadPage={onUpdaterOpenDownloadPage}
          />

          <Separator />

          <FieldSet>
            <FieldLegend variant="label">关于</FieldLegend>
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">odela</span>
                {info ? (
                  <Badge variant="secondary">v{info.version}</Badge>
                ) : infoError ? (
                  <span className="text-xs text-muted-foreground">{infoError}</span>
                ) : (
                  <Skeleton className="h-5 w-14 rounded-full" />
                )}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                个人电脑上的常驻 Bot 产品：每个 Bot 有自己的名字、头像和目录，通过对话把事务交给它。
              </p>
            </div>
          </FieldSet>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
