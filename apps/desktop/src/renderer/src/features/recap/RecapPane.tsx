import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageSquareQuote, Send, Square, X } from 'lucide-react'
import type { WorkspaceBtwRecord } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@/components/ui/input-group'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Item, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item'

export function RecapPane({ sessionId }: { sessionId: string }): React.JSX.Element {
  const { t } = useTranslation()
  const [records, setRecords] = useState<WorkspaceBtwRecord[]>([])
  const [question, setQuestion] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const off = window.odela.core.onEvent((event) => {
      if (!active || event.sessionId !== sessionId) return
      if (event.type === 'btw.record') {
        const record = event.record
        setRecords((current) => {
          const index = current.findIndex((item) => item.id === record.id)
          if (index === -1) return [record, ...current]
          return current.map((item, i) => (i === index ? record : item))
        })
      }
      if (event.type === 'btw.delta') {
        setRecords((current) =>
          current.map((record) =>
            record.id === event.recordId
              ? { ...record, answer: record.answer + event.delta }
              : record
          )
        )
      }
    })
    void window.odela.core
      .btwHistory(sessionId)
      .then((history) => {
        if (!active) return
        setRecords((current) => {
          const merged = new Map(current.map((record) => [record.id, record]))
          for (const record of history) merged.set(record.id, record)
          return [...merged.values()]
        })
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : t('session.recap.readFailed'))
      })
    return () => {
      active = false
      off()
    }
  }, [sessionId])

  async function ask(): Promise<void> {
    const text = question.trim()
    if (!text) return
    setBusy(true)
    setError(null)
    try {
      await window.odela.core.btwAsk(sessionId, text)
      setQuestion('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('session.recap.askFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function cancel(record: WorkspaceBtwRecord): Promise<void> {
    try {
      await window.odela.core.btwCancel(sessionId, record.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('session.recap.cancelFailed'))
    }
  }

  const running = records.find((record) => record.status === 'running')

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <MessageSquareQuote className="size-3.5 text-muted-foreground" />
        <span className="text-xs font-medium">{t('session.recap.header')}</span>
        {running ? (
          <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label={t('session.recap.cancelAria')} onClick={() => void cancel(running)}>
            <X />
          </Button>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center border-b border-border p-2">
        <InputGroup className="h-8">
          <InputGroupInput
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={t('session.recap.placeholder')}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void ask()
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label={t('session.recap.sendAria')}
              disabled={busy || !question.trim()}
              onClick={() => void ask()}
            >
              {running ? <Square className="fill-current" /> : <Send />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 text-xs">
        {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
        {records.length === 0 ? (
          <Empty className="flex-none border-0 p-4 md:p-4">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MessageSquareQuote />
              </EmptyMedia>
              <EmptyTitle>{t('session.recap.empty')}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : null}
        {records.map((record) => (
          <Item key={record.id} variant="outline" size="sm" className="flex-col items-stretch">
            <ItemContent>
              <ItemTitle className="line-clamp-none">{record.question}</ItemTitle>
              <ItemDescription className="whitespace-pre-wrap">
                {record.answer || (record.status === 'running' ? t('session.recap.thinking') : '')}
              </ItemDescription>
            </ItemContent>
            <Badge variant={record.status === 'running' ? 'secondary' : 'outline'}>
              {record.status}
            </Badge>
          </Item>
        ))}
      </div>
    </div>
  )
}
