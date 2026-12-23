import { CircleAlertIcon } from 'lucide-react'
import { useState } from 'react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import type { UpdaterState } from '@shared/updater'
import type { PreferencesPatch } from '@shared/preferences'
import { describeBridgeError } from '@/bridge/desktop-bridge'
import { SettingsInstallConfirmDialog } from './settings-install-confirm-dialog'

interface SettingsUpdateSectionProps {
  updater: UpdaterState | null
  platform?: string
  autoCheckUpdates: boolean
  preferencesReady: boolean
  onUpdatePreferences: (patch: PreferencesPatch) => Promise<unknown>
  onCheck: () => Promise<unknown>
  onDownload: () => Promise<unknown>
  onInstall: () => Promise<void>
  onOpenDownloadPage: () => Promise<void>
}

export function SettingsUpdateSection({
  updater,
  platform = '',
  autoCheckUpdates,
  preferencesReady,
  onUpdatePreferences,
  onCheck,
  onDownload,
  onInstall,
  onOpenDownloadPage,
}: SettingsUpdateSectionProps) {
  const [pending, setPending] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmInstall, setConfirmInstall] = useState(false)

  const run = async (key: string, action: () => Promise<unknown>) => {
    if (pending) return
    setPending(key)
    setActionError(null)
    try {
      await action()
    } catch (cause) {
      setActionError(`操作失败：${describeBridgeError(cause)}`)
    } finally {
      setPending(null)
    }
  }

  const toggleAutoCheck = async (checked: boolean) => {
    setActionError(null)
    try {
      await onUpdatePreferences({ autoCheckUpdates: checked })
    } catch (cause) {
      setActionError(`保存偏好失败：${describeBridgeError(cause)}`)
    }
  }

  const status = updater?.status ?? null
  const version = updater?.version ?? '—'

  return (
    <FieldSet>
      <FieldLegend variant="label">更新</FieldLegend>
      {!updater ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <FieldGroup>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>当前版本</FieldTitle>
                <FieldDescription>桌面端产品版本（安装包版本源）</FieldDescription>
              </FieldContent>
              <Badge variant="secondary" className="font-mono font-normal">
                v{version}
              </Badge>
            </Field>

            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle id="pref-auto-update-label">自动检查更新</FieldTitle>
                <FieldDescription>
                  启动约 5 秒后检查一次，之后每 6 小时检查；发现更新后静默下载，不强制重启。
                </FieldDescription>
              </FieldContent>
              <Switch
                aria-labelledby="pref-auto-update-label"
                checked={autoCheckUpdates}
                disabled={!preferencesReady}
                onCheckedChange={(checked) => void toggleAutoCheck(checked)}
              />
            </Field>
          </FieldGroup>

          {status === 'disabled' ? (
            <p className="text-xs text-muted-foreground">开发模式或未打包构建不检查更新。</p>
          ) : null}

          {status === 'checking' ? (
            <p role="status" className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner aria-label="正在检查更新" />
              正在检查更新…
            </p>
          ) : null}

          {status === 'not-available' ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">已是最新版本。</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending !== null}
                onClick={() => void run('check', onCheck)}
              >
                {pending === 'check' ? <Spinner aria-label="正在检查更新" /> : null}
                检查更新
              </Button>
            </div>
          ) : null}

          {status === 'available' ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">
                发现新版本 v{updater.availableVersion ?? ''}
              </p>
              {updater.releaseNotes ? (
                <p className="line-clamp-4 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {updater.releaseNotes}
                </p>
              ) : null}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={pending !== null}
                  onClick={() => void run('download', onDownload)}
                >
                  {pending === 'download' ? <Spinner aria-label="正在下载更新" /> : null}
                  下载更新
                </Button>
              </div>
            </div>
          ) : null}

          {status === 'downloading' ? (
            <div className="flex flex-col gap-2">
              <p role="status" className="text-xs text-muted-foreground">
                正在下载更新… {Math.round(updater.percent ?? 0)}%
              </p>
              <Progress value={Math.round(updater.percent ?? 0)} aria-label="更新下载进度" />
            </div>
          ) : null}

          {status === 'downloaded' ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">
                已下载 v{updater.availableVersion ?? ''}，重启后安装
              </p>
              {updater.releaseNotes ? (
                <p className="line-clamp-4 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {updater.releaseNotes}
                </p>
              ) : null}
              {platform !== 'darwin' ? (
                <p className="text-xs text-muted-foreground">
                  Windows/Linux 构建未签名，系统安装时可能提示确认。
                </p>
              ) : null}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={pending !== null}
                  onClick={() => setConfirmInstall(true)}
                >
                  重启安装
                </Button>
              </div>
            </div>
          ) : null}

          {status === 'manual-required' ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">
                发现新版本 v{updater.availableVersion ?? ''}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                当前平台无法自动安装更新，请前往下载页手动下载安装。
              </p>
              {updater.releaseNotes ? (
                <p className="line-clamp-4 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {updater.releaseNotes}
                </p>
              ) : null}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={pending !== null}
                  onClick={() => void run('download-page', onOpenDownloadPage)}
                >
                  前往下载页
                </Button>
              </div>
            </div>
          ) : null}

          {status === 'error' ? (
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden="true" />
              <AlertTitle>更新失败</AlertTitle>
              <AlertDescription>{updater.error ?? '更新失败，请稍后重试。'}</AlertDescription>
              <AlertAction>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={pending !== null}
                    onClick={() => void run('check', onCheck)}
                  >
                    {pending === 'check' ? <Spinner aria-label="正在重试" /> : null}
                    重试
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={pending !== null}
                    onClick={() => void run('download-page', onOpenDownloadPage)}
                  >
                    下载页
                  </Button>
                </div>
              </AlertAction>
            </Alert>
          ) : null}

          {status === 'idle' ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">尚未检查更新。</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending !== null}
                onClick={() => void run('check', onCheck)}
              >
                {pending === 'check' ? <Spinner aria-label="正在检查更新" /> : null}
                检查更新
              </Button>
            </div>
          ) : null}

          {actionError ? (
            <p role="alert" className="text-xs text-destructive">
              {actionError}
            </p>
          ) : null}
        </div>
      )}

      <SettingsInstallConfirmDialog
        open={confirmInstall}
        version={updater?.availableVersion}
        pending={pending === 'install'}
        onOpenChange={setConfirmInstall}
        onConfirm={() => {
          void run('install', onInstall).then(() => setConfirmInstall(false))
        }}
      />
    </FieldSet>
  )
}
