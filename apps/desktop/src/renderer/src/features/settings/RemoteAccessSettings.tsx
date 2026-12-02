import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Copy, Play, QrCode, RefreshCw, Square } from 'lucide-react'
import type { RemoteAccessInfo } from '@shared/remote'
import { remotePairingPayload } from '@shared/remote'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field'
import { Separator } from '@/components/ui/separator'

const APK_DEV_PATH = 'apps/mobile/dist/odela-mobile.apk'

export function RemoteAccessSettings(): React.JSX.Element {
  const [info, setInfo] = useState<RemoteAccessInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void window.odela.remote
      .getInfo()
      .then((next) => {
        if (active) setInfo(next)
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : '无法读取远程访问状态')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    const off = window.odela.remote.onInfo((next) => {
      if (active) setInfo(next)
    })
    return () => {
      active = false
      off()
    }
  }, [])

  async function run(action: 'start' | 'stop'): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      setInfo(action === 'start' ? await window.odela.remote.start() : await window.odela.remote.stop())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  const status = info?.status ?? 'idle'
  const payload = info ? remotePairingPayload(info) : null
  const pairingJson = payload ? JSON.stringify(payload) : null
  const running = status === 'running' && pairingJson !== null

  return (
    <div className="flex flex-col gap-4">
      <Field orientation="horizontal" className="items-start">
        <FieldContent>
          <FieldTitle className="flex items-center gap-2">
            远程访问
            <StatusBadge status={status} />
          </FieldTitle>
          <FieldDescription className="text-xs">
            手机与电脑需在同一局域网。中继为明文 HTTP/WS，仅用于可信网络；关闭应用会停止中继。
          </FieldDescription>
        </FieldContent>
        <div className="flex gap-1.5">
          {status === 'running' ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void run('stop')}
            >
              <Square data-icon="inline-start" />
              停止中继
            </Button>
          ) : (
            <Button size="sm" disabled={busy || status === 'starting'} onClick={() => void run('start')}>
              {status === 'error' ? (
                <RefreshCw data-icon="inline-start" />
              ) : (
                <Play data-icon="inline-start" />
              )}
              {status === 'error' ? '重试' : status === 'starting' ? '启动中…' : '启动中继'}
            </Button>
          )}
        </div>
      </Field>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {info?.error ? (
        <Alert variant="destructive">
          <AlertDescription>{info.error}</AlertDescription>
        </Alert>
      ) : null}

      {loading && !info ? (
        <p className="text-xs text-muted-foreground">正在读取远程访问状态…</p>
      ) : null}

      {status === 'starting' ? (
        <p className="text-xs text-muted-foreground">正在启动中继并检查 healthz…</p>
      ) : null}

      {!running && info && status !== 'starting' && !info.error ? (
        <p className="text-xs text-muted-foreground">
          中继未运行。启动后会在这里显示配对二维码和安装入口。
        </p>
      ) : null}

      {running && info && pairingJson ? (
        <>
          <Separator />
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex flex-col items-center gap-2">
              <QrImage value={pairingJson} size={208} label="配对二维码" />
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <QrCode className="size-3.5" />
                用 odela 手机版扫描配对
              </span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <CopyRow
                label="中继地址（baseUrl）"
                value={info.relayUrl ?? ''}
                display={maskRelayUrl(info.relayUrl ?? '')}
              />
              <CopyRow
                label="配对令牌（token）"
                value={info.token ?? ''}
                display="••••••••••••••••"
              />
              <div className="text-xs text-muted-foreground">
                局域网地址 {info.lanAddress}:{info.relayPort} · 协议版本 {info.protocolVersion}
              </div>
            </div>
          </div>

          <Separator />
          <div className="flex flex-col gap-3">
            <div>
              <div className="text-sm font-medium">安装 Android 版</div>
              <div className="text-xs text-muted-foreground">
                iOS 未签名包仅用于 CI 验证，不能直接安装；正式安装需要 Apple 签名或 TestFlight。
              </div>
            </div>
            {info.installUrl ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <QrImage value={info.installUrl} size={132} label="Android 安装二维码" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <CopyRow label="APK 下载地址" value={info.installUrl} />
                  <a
                    className="w-fit text-xs text-primary underline-offset-4 hover:underline"
                    href={info.installUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    在浏览器中打开
                  </a>
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                APK 未构建。将 Android 安装包放到 {APK_DEV_PATH} 后重启中继即可提供下载。
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}

function StatusBadge({ status }: { status: RemoteAccessInfo['status'] }): React.JSX.Element {
  if (status === 'running') return <Badge>运行中</Badge>
  if (status === 'starting') return <Badge variant="secondary">启动中</Badge>
  if (status === 'error') return <Badge variant="destructive">异常</Badge>
  return <Badge variant="outline">未启动</Badge>
}

function QrImage({
  value,
  size,
  label
}: {
  value: string
  size: number
  label: string
}): React.JSX.Element {
  const [source, setSource] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setSource(null)
    setError(null)
    void QRCode.toDataURL(value, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: size,
      color: { dark: '#111111', light: '#ffffff' }
    })
      .then((url) => {
        if (active) setSource(url)
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : '二维码生成失败')
      })
    return () => {
      active = false
    }
  }, [value, size])

  if (error) {
    return (
      <div
        className="flex items-center justify-center rounded-md border border-dashed p-2 text-center text-xs text-muted-foreground"
        style={{ width: size, height: size }}
      >
        {error}
      </div>
    )
  }

  if (!source) {
    return (
      <div
        className="flex items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground"
        style={{ width: size, height: size }}
      >
        生成中…
      </div>
    )
  }

  return (
    <img
      src={source}
      alt={label}
      width={size}
      height={size}
      className="rounded-md bg-white p-1"
      style={{ width: size, height: size }}
    />
  )
}

function maskRelayUrl(value: string): string {
  return value.replace(/\/c\/[^/]+/, '/c/…')
}

function CopyRow({
  label,
  value,
  display
}: {
  label: string
  value: string
  display?: string
}): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)

  async function copy(): Promise<void> {
    setFailed(false)
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
      setFailed(true)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-start gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md bg-muted px-2 py-1.5 text-xs">
          {display ?? value}
        </code>
        <Button variant="outline" size="sm" className="shrink-0" onClick={() => void copy()}>
          <Copy data-icon="inline-start" />
          {copied ? '已复制' : failed ? '复制失败' : '复制'}
        </Button>
      </div>
    </div>
  )
}
