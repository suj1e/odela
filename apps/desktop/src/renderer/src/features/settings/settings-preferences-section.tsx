import { CircleAlertIcon } from 'lucide-react'
import { useState } from 'react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import type { DesktopCapabilities } from '@shared/bridge'
import type { HerdrIntegrationStatus } from '@shared/herdr'
import { cn } from '@/lib/utils'
import type { Preferences, PreferencesPatch } from '@shared/preferences'
import { describeBridgeError } from '@/bridge/desktop-bridge'

interface SettingsPreferencesSectionProps {
  preferences: Preferences | null
  loading: boolean
  error: string | null
  capabilities: DesktopCapabilities | null
  herdrStatus?: HerdrIntegrationStatus | null
  platform: string
  onUpdate: (patch: PreferencesPatch) => Promise<Preferences>
  onRetry: () => void
  onOpenNotificationSettings: () => Promise<void>
}

export function SettingsPreferencesSection({
  preferences,
  loading,
  error,
  capabilities,
  herdrStatus,
  platform,
  onUpdate,
  onRetry,
  onOpenNotificationSettings,
}: SettingsPreferencesSectionProps) {
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notificationActionError, setNotificationActionError] = useState<string | null>(null)

  const update = async (key: string, patch: PreferencesPatch) => {
    if (!preferences || savingKey) return
    setSavingKey(key)
    setSaveError(null)
    try {
      await onUpdate(patch)
    } catch (cause) {
      setSaveError(`保存偏好失败：${describeBridgeError(cause)}`)
    } finally {
      setSavingKey(null)
    }
  }

  const openNotificationSettings = async () => {
    setNotificationActionError(null)
    try {
      await onOpenNotificationSettings()
    } catch (cause) {
      setNotificationActionError(`无法打开系统通知设置：${describeBridgeError(cause)}`)
    }
  }

  if (!preferences && loading) {
    return (
      <FieldSet>
        <FieldLegend variant="label">桌面偏好</FieldLegend>
        <div className="flex flex-col gap-3" aria-hidden="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </FieldSet>
    )
  }

  if (!preferences) {
    return (
      <FieldSet>
        <FieldLegend variant="label">桌面偏好</FieldLegend>
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>无法读取桌面偏好</AlertTitle>
          <AlertDescription>{error ?? '请稍后重试。'}</AlertDescription>
          <AlertAction>
            <Button type="button" variant="outline" size="xs" onClick={onRetry}>
              重试
            </Button>
          </AlertAction>
        </Alert>
      </FieldSet>
    )
  }

  const trayAvailable = capabilities?.trayAvailable ?? false
  const notificationsSupported = capabilities?.notificationsSupported ?? true
  const notificationsError = capabilities?.notificationsError
  const shortcutFailed = capabilities?.shortcutState === 'failed'
  const saving = savingKey !== null
  const shortcutLabel = platform === 'darwin' ? '⌘⇧O' : 'Ctrl+Shift+O'

  return (
    <FieldSet>
      <FieldLegend variant="label">桌面偏好</FieldLegend>
      <FieldGroup>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldTitle id="pref-quit-on-close-label">关闭窗口时退出 odela</FieldTitle>
            <FieldDescription>
              {!trayAvailable
                ? platform === 'darwin'
                  ? '当前环境未启用菜单栏图标，关闭窗口将退出 odela。'
                  : '当前环境未启用系统托盘，关闭窗口将退出 odela。'
                : platform === 'darwin'
                  ? '开启时点击窗口关闭按钮将退出 odela；关闭时隐藏窗口，可从程序坞或菜单栏图标恢复。'
                  : '开启时点击窗口关闭按钮将退出 odela；关闭时最小化到托盘继续运行。'}
            </FieldDescription>
          </FieldContent>
          <Switch
            aria-labelledby="pref-quit-on-close-label"
            checked={!preferences.closeToTray}
            disabled={!trayAvailable || saving}
            onCheckedChange={(checked) => void update('closeToTray', { closeToTray: !checked })}
          />
        </Field>

        <Field orientation="horizontal">
          <FieldContent>
            <FieldTitle id="pref-notifications-label">桌面通知</FieldTitle>
            <FieldDescription>
              {notificationsSupported
                ? '窗口未聚焦时，收到 Bot 新消息显示系统通知。'
                : '当前系统不支持桌面通知。'}
            </FieldDescription>
            {notificationsError ? (
              <p role="alert" className="text-xs text-destructive">
                {notificationsError}
              </p>
            ) : null}
            {notificationActionError ? (
              <p role="alert" className="text-xs text-destructive">
                {notificationActionError}
              </p>
            ) : null}
          </FieldContent>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <Switch
              aria-labelledby="pref-notifications-label"
              checked={preferences.notificationsEnabled}
              disabled={!notificationsSupported || saving}
              onCheckedChange={(checked) => void update('notificationsEnabled', { notificationsEnabled: checked })}
            />
            {notificationsSupported && (platform === 'win32' || platform === 'darwin') ? (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => void openNotificationSettings()}
              >
                打开系统通知设置
              </Button>
            ) : null}
          </div>
        </Field>

        <Field orientation="horizontal">
          <FieldContent>
            <FieldTitle id="pref-shortcut-label">全局快捷键</FieldTitle>
            <FieldDescription>
              按 {shortcutLabel} 显示或隐藏 odela 窗口。
            </FieldDescription>
            {shortcutFailed ? (
              <p role="alert" className="text-xs text-destructive">
                {capabilities?.shortcutError ?? '全局快捷键注册失败，可能被其他应用占用。'}
              </p>
            ) : null}
          </FieldContent>
          <Switch
            aria-labelledby="pref-shortcut-label"
            checked={preferences.globalShortcutEnabled}
            disabled={saving}
            onCheckedChange={(checked) => void update('globalShortcutEnabled', { globalShortcutEnabled: checked })}
          />
        </Field>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldTitle id="pref-herdr-app-label">在 herdr-app 中显示 Bot 终端</FieldTitle>
            <FieldDescription>
              在 herdr-app 的 odela bots space 中以标签页显示 Bot 终端（可选，herdr-app 未运行时不显示）
            </FieldDescription>
            <p
              role="status"
              className={cn(
                'text-xs',
                herdrStatus?.state === 'error' ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {herdrStatus?.message ?? '尚未同步到 herdr-app'}
            </p>
          </FieldContent>
          <Switch
            aria-labelledby="pref-herdr-app-label"
            checked={preferences.showBotInHerdrApp}
            disabled={saving}
            onCheckedChange={(checked) => void update('showBotInHerdrApp', { showBotInHerdrApp: checked })}
          />
        </Field>
      </FieldGroup>
      {saveError ? (
        <p role="alert" className="text-xs text-destructive">
          {saveError}
        </p>
      ) : null}
    </FieldSet>
  )
}
