import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bot,
  RotateCw
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { normalizeInputUrl } from '@shared/browser'
import type { BrowserTab } from '@shared/browser'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupInput } from '@/components/ui/input-group'
import { cn } from 'cn'
import { Hint } from '@/features/hints/Hint'

export function BrowserPane({
  active,
  suspended = false,
  agentControlled = false,
  onTitleChange
}: {
  active: boolean
  suspended?: boolean
  agentControlled?: boolean
  onTitleChange?: (title: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [tab, setTab] = useState<BrowserTab | null>(null)
  const [address, setAddress] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const tabIdRef = useRef<string | null>(null)
  const addressFocused = useRef(false)
  const created = useRef(false)
  const closeTimer = useRef<number | undefined>(undefined)

  function reportError(error: unknown): void {
    toast.error(error instanceof Error ? error.message : t('panes.browser.actionFailed'))
  }

  useEffect(() => {
    window.clearTimeout(closeTimer.current)
    const offUpdated = window.odela.browser.onUpdated((tabs) => {
      const own = tabIdRef.current
        ? (tabs.find((candidate) => candidate.id === tabIdRef.current) ?? null)
        : null
      if (!own) return
      setTab(own)
      if (!addressFocused.current) setAddress(own.url)
    })

    if (!created.current) {
      created.current = true
      void window.odela.browser
        .create()
        .then((tabs) => {
          const own = tabs.find((candidate) => candidate.active) ?? tabs.at(-1) ?? null
          tabIdRef.current = own?.id ?? null
          setTab(own)
          setAddress(own?.url ?? '')
        })
        .catch(reportError)
    }

    return () => {
      offUpdated()
      const id = tabIdRef.current
      if (!id) return
      closeTimer.current = window.setTimeout(() => {
        void window.odela.browser.close(id).catch(() => undefined)
        tabIdRef.current = null
      }, 0)
    }
  }, [])

  useEffect(() => {
    if (!tab || (!tab.title && !tab.url)) return
    let fallback = t('panes.tabs.browser')
    if (tab.url) {
      try {
        fallback = new URL(tab.url).hostname || t('panes.tabs.browser')
      } catch {
        fallback = t('panes.tabs.browser')
      }
    }
    onTitleChange?.(tab.title.trim() || fallback)
  }, [onTitleChange, t, tab?.title, tab?.url])

  useEffect(() => {
    const element = contentRef.current
    const id = tabIdRef.current
    if (!element || !id) return

    const update = (): void => {
      const rect = element.getBoundingClientRect()
      void window.odela.browser
        .setTabBounds(id, {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        })
        .catch(reportError)
    }

    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    update()

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [active, tab?.id])

  useEffect(() => {
    const id = tabIdRef.current
    if (!id) return
    if (active) void window.odela.browser.select(id).catch(reportError)
    void window.odela.browser.setTabVisible(id, active && !suspended).catch(reportError)
  }, [active, suspended, tab?.id])

  function navigate(): void {
    if (!tab) return
    const url = normalizeInputUrl(address)
    if (!url) {
      toast.error(t('panes.browser.invalidUrl'))
      return
    }
    window.odela.browser.navigate(tab.id, url).then(() => setAddress(url)).catch(reportError)
  }

  function openExternal(): void {
    if (!tab?.url) return
    void window.odela.files.openExternal(tab.url).catch(reportError)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-2">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('panes.browser.back')}
          disabled={!tab?.canGoBack}
          onClick={() => tab && void window.odela.browser.back(tab.id).catch(reportError)}
        >
          <ArrowLeft />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('panes.browser.forward')}
          disabled={!tab?.canGoForward}
          onClick={() => tab && void window.odela.browser.forward(tab.id).catch(reportError)}
        >
          <ArrowRight />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('panes.browser.reload')}
          disabled={!tab}
          onClick={() => tab && void window.odela.browser.reload(tab.id).catch(reportError)}
        >
          <RotateCw className={cn(tab?.loading && 'animate-spin')} />
        </Button>

        <InputGroup className="h-8 flex-1">
          <InputGroupInput
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            onFocus={() => {
              addressFocused.current = true
            }}
            onBlur={() => {
              addressFocused.current = false
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') navigate()
            }}
            placeholder="https://"
            className="h-8 rounded-lg px-2.5 text-xs"
            aria-label={t('panes.browser.address')}
          />
        </InputGroup>

        {agentControlled ? (
          <Hint label={t('panes.browser.agentControlled')}>
            <Badge
              variant="outline"
              className="h-8 shrink-0 gap-1.5 rounded-lg px-2 text-[11px] font-normal text-muted-foreground"
            >
              <Bot className="size-3.5" />
              agent
            </Badge>
          </Hint>
        ) : null}

        <Hint label={t('panes.browser.openExternal')}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('panes.browser.openExternal')}
            disabled={!tab?.url}
            onClick={openExternal}
          >
            <ArrowUpRight />
          </Button>
        </Hint>
      </div>

      {/* Native WebContentsView cannot be clipped by the island radius; inset its bounds. */}
      <div ref={contentRef} className="relative m-1.5 min-h-0 flex-1 overflow-hidden rounded-lg bg-canvas" />
    </div>
  )
}
