import { CircleAlertIcon } from 'lucide-react'
import { useState } from 'react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { DaemonConnectionState } from '@shared/bridge'

interface ConnectionBannerProps {
  connection: DaemonConnectionState
  startup: boolean
  onRetry: () => Promise<void>
}

export function ConnectionBanner({ connection, startup, onRetry }: ConnectionBannerProps) {
  const [pending, setPending] = useState(false)
  if (connection.state === 'connected' || connection.state === 'connecting') return null

  const isStartup = startup
  const launchHint =
    isStartup && connection.error && /odelad/.test(connection.error) ? connection.error : null

  const retry = async () => {
    if (pending) return
    setPending(true)
    try {
      await onRetry()
    } catch {
      // 失败状态由 store 的 connection 状态呈现，界面保持可见错误与重试。
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="px-6 pt-4">
      <Alert variant="destructive">
        <CircleAlertIcon aria-hidden="true" />
        <AlertTitle>{isStartup ? '无法连接 odela daemon' : '与 odela 的连接已断开'}</AlertTitle>
        <AlertDescription>
          {isStartup
            ? '确认 odelad 已在本机运行，然后重试。'
            : '正在自动重连；恢复后会重新加载 Bot 与消息。'}
          {launchHint ? <span className="mt-1 block text-xs">{launchHint}</span> : null}
        </AlertDescription>
        <AlertAction>
          <Button type="button" variant="outline" size="xs" disabled={pending} onClick={() => void retry()}>
            {pending ? <Spinner aria-label="正在重试" /> : null}
            {isStartup ? '重试' : '立即重试'}
          </Button>
        </AlertAction>
      </Alert>
    </div>
  )
}
