import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import { Copy, Play, QrCode, RefreshCw, Square } from 'lucide-react'
import type { RemoteAccessInfo } from '@shared/remote'
import { remotePairingPayload } from '@shared/remote'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field'
import { Separator } from '@/components/ui/separator'

export function RemoteAccessSettings(): React.JSX.Element {
  const { t } = useTranslation()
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
        if (active)
          setError(reason instanceof Error ? reason.message : t('settings.remote.errors.readStatus'))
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
      setError(reason instanceof Error ? reason.message : t('settings.remote.errors.actionFailed'))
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
            {t('settings.remote.title')}
            <StatusBadge status={status} />
          </FieldTitle>
          <FieldDescription className="text-xs">
            {t('settings.remote.description')}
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
              {t('settings.remote.actions.stop')}
            </Button>
          ) : (
            <Button size="sm" disabled={busy || status === 'starting'} onClick={() => void run('start')}>
              {status === 'error' ? (
                <RefreshCw data-icon="inline-start" />
              ) : (
                <Play data-icon="inline-start" />
              )}
              {status === 'error'
                ? t('settings.remote.actions.retry')
                : status === 'starting'
                  ? t('settings.remote.actions.starting')
                  : t('settings.remote.actions.start')}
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
        <p className="text-xs text-muted-foreground">{t('settings.remote.loading')}</p>
      ) : null}

      {status === 'starting' ? (
        <p className="text-xs text-muted-foreground">{t('settings.remote.startingDetail')}</p>
      ) : null}

      {!running && info && status !== 'starting' && !info.error ? (
        <p className="text-xs text-muted-foreground">{t('settings.remote.idleHint')}</p>
      ) : null}

      {running && info && pairingJson ? (
        <>
          <Separator />
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex flex-col items-center gap-2">
              <QrImage
                value={pairingJson}
                size={208}
                label={t('settings.remote.qr.label')}
              />
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <QrCode className="size-3.5" />
                {t('settings.remote.qr.scanHint')}
              </span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <CopyRow
                label={t('settings.remote.copy.label')}
                value={info.relayUrl ?? ''}
                display={maskRelayUrl(info.relayUrl ?? '')}
              />
              <CopyRow
                label={t('settings.remote.copy.tokenLabel')}
                value={info.token ?? ''}
                display="••••••••••••••••"
              />
              <div className="text-xs text-muted-foreground">
                {t('settings.remote.lanAddress', {
                  address: info.lanAddress,
                  port: info.relayPort,
                  version: info.protocolVersion
                })}
              </div>
            </div>
          </div>

        </>
      ) : null}
    </div>
  )
}

function StatusBadge({ status }: { status: RemoteAccessInfo['status'] }): React.JSX.Element {
  const { t } = useTranslation()
  if (status === 'running') return <Badge>{t('settings.remote.status.running')}</Badge>
  if (status === 'starting')
    return <Badge variant="secondary">{t('settings.remote.status.starting')}</Badge>
  if (status === 'error')
    return <Badge variant="destructive">{t('settings.remote.status.error')}</Badge>
  return <Badge variant="outline">{t('settings.remote.status.idle')}</Badge>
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
  const { t } = useTranslation()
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
        if (active) setError(reason instanceof Error ? reason.message : t('settings.remote.qr.failed'))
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
        {t('settings.remote.qr.generating')}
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
  const { t } = useTranslation()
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
          {copied
            ? t('settings.remote.copy.copied')
            : failed
              ? t('settings.remote.copy.failed')
              : t('settings.remote.copy.button')}
        </Button>
      </div>
    </div>
  )
}
