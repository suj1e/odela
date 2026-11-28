import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Globe2,
  Plus,
  RotateCw,
  Search,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { normalizeInputUrl } from '@shared/browser'
import type {
  BrowserDownload,
  BrowserFindResult,
  BrowserHistoryEntry,
  BrowserTab
} from '@shared/browser'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { DownloadsPopover, FindBar, HistoryPopover } from './BrowserOverlays'

const ZOOM_PRESETS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const

export function BrowserPane({
  active,
  suspended = false,
  onTitleChange
}: {
  active: boolean
  suspended?: boolean
  onTitleChange?: (title: string) => void
}): React.JSX.Element {
  const [tabs, setTabs] = useState<BrowserTab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [address, setAddress] = useState('')
  const [zoom, setZoom] = useState(1)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyEntries, setHistoryEntries] = useState<BrowserHistoryEntry[]>([])
  const [downloadsOpen, setDownloadsOpen] = useState(false)
  const [downloads, setDownloads] = useState<BrowserDownload[]>([])
  const [zoomOpen, setZoomOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findResult, setFindResult] = useState<BrowserFindResult | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  const contentRef = useRef<HTMLDivElement>(null)
  const findInputRef = useRef<HTMLInputElement>(null)
  const addressFocused = useRef(false)
  const created = useRef(false)
  const findSequence = useRef(0)
  const findTimer = useRef<number | undefined>(undefined)
  const statusTimer = useRef<number | undefined>(undefined)

  const activeTab = tabs.find((tab) => tab.id === activeId) ?? null
  const overlayOpen = historyOpen || downloadsOpen || zoomOpen
  const presetZoom = ZOOM_PRESETS.find((preset) => Math.abs(preset - zoom) < 0.01)
  const findTotal = findResult?.matches.length ?? 0
  const findActive = findResult && findResult.activeMatch >= 0 ? findResult.activeMatch + 1 : 0

  function reportError(error: unknown): void {
    setStatus(error instanceof Error ? error.message : '操作失败')
  }

  useEffect(() => {
    let fallback = 'Browser'
    if (activeTab?.url) {
      try {
        fallback = new URL(activeTab.url).hostname || 'Browser'
      } catch {
        fallback = 'Browser'
      }
    }
    onTitleChange?.(activeTab?.title.trim() || fallback)
  }, [activeTab?.title, activeTab?.url, onTitleChange])

  useEffect(() => {
    const offUpdated = window.odela.browser.onUpdated((next) => {
      setTabs(next)
      const current = next.find((tab) => tab.active)
      if (current) {
        setActiveId(current.id)
        if (!addressFocused.current) setAddress(current.url)
      }
    })
    const offDownloads = window.odela.browser.onDownloads(setDownloads)

    if (!created.current) {
      created.current = true
      void window.odela.browser
        .create()
        .then((next) => {
          setTabs(next)
          const current = next.find((tab) => tab.active) ?? next[0]
          setActiveId(current?.id ?? null)
          setAddress(current?.url ?? '')
        })
        .catch(reportError)
    }

    return () => {
      offUpdated()
      offDownloads()
    }
  }, [])

  useEffect(() => {
    const element = contentRef.current
    if (!element) return

    const update = (): void => {
      const rect = element.getBoundingClientRect()
      void window.odela.browser.setBounds({
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      })
    }

    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    update()

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [activeId])

  useEffect(() => {
    void window.odela.browser.setVisible(active && !suspended && !overlayOpen)
  }, [active, activeId, overlayOpen, suspended])

  useEffect(
    () => () => {
      void window.odela.browser.setVisible(false)
      clearTimeout(findTimer.current)
      clearTimeout(statusTimer.current)
    },
    []
  )

  useEffect(() => {
    if (!activeId) return
    void window.odela.browser.getZoom(activeId).then(setZoom).catch(reportError)
  }, [activeId])

  useEffect(() => {
    findSequence.current += 1
    setFindResult(null)
  }, [activeId])

  useEffect(() => {
    if (!findOpen) return
    findInputRef.current?.focus()
    findInputRef.current?.select()
  }, [findOpen])

  useEffect(() => {
    if (!findOpen || !activeId) return
    const tabId = activeId
    return () => {
      void window.odela.browser.stopFind(tabId).catch(() => undefined)
    }
  }, [findOpen, activeId])

  useEffect(() => {
    if (!active) return
    const handler = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setFindOpen(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [active])

  useEffect(() => {
    if (!historyOpen) return
    void window.odela.browser.history(100).then(setHistoryEntries).catch(reportError)
  }, [historyOpen])

  useEffect(() => {
    if (!downloadsOpen) return
    void window.odela.browser.downloads().then(setDownloads).catch(reportError)
  }, [downloadsOpen])

  useEffect(() => {
    if (!status) return
    clearTimeout(statusTimer.current)
    statusTimer.current = setTimeout(() => setStatus(null), 4000)
    return () => {
      clearTimeout(statusTimer.current)
    }
  }, [status])

  function navigate(): void {
    const url = normalizeInputUrl(address)
    if (!url) {
      setStatus('仅支持 http/https 地址')
      return
    }
    if (activeTab) {
      void window.odela.browser.navigate(activeTab.id, url).then(() => setAddress(url)).catch(reportError)
    } else {
      void window.odela.browser.create(url).then(setTabs).catch(reportError)
    }
  }

  function newTab(): void {
    void window.odela.browser.create().then(setTabs).catch(reportError)
  }

  function closeTab(id: string): void {
    void window.odela.browser.close(id).then(setTabs).catch(reportError)
  }

  function applyFind(query: string, findNext: boolean, forward = true): void {
    if (!activeId) return
    if (!query) {
      findSequence.current += 1
      setFindResult({ matches: [], activeMatch: -1 })
      void window.odela.browser.stopFind(activeId).catch(() => undefined)
      return
    }

    const sequence = (findSequence.current += 1)
    void window.odela.browser
      .find(activeId, query, { findNext, forward })
      .then((result) => {
        if (findSequence.current === sequence) setFindResult(result)
      })
      .catch(reportError)
  }

  function changeFindQuery(value: string): void {
    setFindQuery(value)
    clearTimeout(findTimer.current)
    findTimer.current = setTimeout(() => applyFind(value, false), 120)
  }

  function stepFind(forward: boolean): void {
    if (!findQuery) return
    clearTimeout(findTimer.current)
    applyFind(findQuery, true, forward)
  }

  function closeFind(): void {
    clearTimeout(findTimer.current)
    findSequence.current += 1
    setFindOpen(false)
    setFindQuery('')
    setFindResult(null)
    if (activeId) void window.odela.browser.stopFind(activeId).catch(() => undefined)
  }

  function applyZoom(factor: number): void {
    if (!activeTab) return
    void window.odela.browser.setZoom(activeTab.id, factor).then(setZoom).catch(reportError)
  }

  function capture(): void {
    if (!activeTab) return
    void window.odela.browser
      .screenshot(activeTab.id)
      .then((shot) => setStatus(`截图已保存：${shot.path}`))
      .catch(reportError)
  }

  function openHistoryEntry(entry: BrowserHistoryEntry): void {
    setHistoryOpen(false)
    if (activeTab) {
      setAddress(entry.url)
      void window.odela.browser.navigate(activeTab.id, entry.url).catch(reportError)
    } else {
      void window.odela.browser.create(entry.url).then(setTabs).catch(reportError)
    }
  }

  function clearHistory(): void {
    void window.odela.browser
      .clearHistory()
      .then(() => setHistoryEntries([]))
      .catch(reportError)
  }

  function openDownload(id: string): void {
    void window.odela.browser.openDownload(id).catch(reportError)
  }

  function clearDownloads(): void {
    void window.odela.browser
      .clearDownloads()
      .then(() => setDownloads([]))
      .catch(reportError)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border px-2">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="后退"
          disabled={!activeTab?.canGoBack}
          onClick={() => activeTab && void window.odela.browser.back(activeTab.id)}
        >
          <ArrowLeft className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="前进"
          disabled={!activeTab?.canGoForward}
          onClick={() => activeTab && void window.odela.browser.forward(activeTab.id)}
        >
          <ArrowRight className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="刷新"
          disabled={!activeTab}
          onClick={() => activeTab && void window.odela.browser.reload(activeTab.id)}
        >
          <RotateCw className="size-3.5" />
        </Button>
        <Input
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
          className="h-7 flex-1 rounded-md px-2 text-xs"
          aria-label="地址"
        />
        <Button variant="ghost" size="icon-sm" aria-label="新标签" onClick={newTab}>
          <Plus className="size-3.5" />
        </Button>
      </div>

      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border px-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className="group flex h-6 max-w-40 min-w-0 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground data-[active=true]:bg-muted data-[active=true]:text-foreground"
              data-active={tab.id === activeId}
            >
              <Globe2 className="size-3 shrink-0" />
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left"
                title={tab.title || tab.url}
                onClick={() => void window.odela.browser.select(tab.id).then(setTabs).catch(reportError)}
              >
                {tab.title || tab.url || 'New tab'}
              </button>
              <button
                type="button"
                className="opacity-0 group-hover:opacity-100"
                aria-label="关闭标签"
                onClick={() => closeTab(tab.id)}
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>

        {status && (
          <span
            className="hidden max-w-40 truncate text-[10px] text-muted-foreground sm:inline-block"
            title={status}
          >
            {status}
          </span>
        )}

        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            variant={findOpen ? 'secondary' : 'ghost'}
            size="icon-xs"
            aria-label="页面内查找"
            title="页面内查找 (⌘F)"
            onClick={() => (findOpen ? closeFind() : setFindOpen(true))}
          >
            <Search className="size-3" />
          </Button>

          <HistoryPopover
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            entries={historyEntries}
            onClear={clearHistory}
            onOpen={openHistoryEntry}
          />

          <DownloadsPopover
            open={downloadsOpen}
            onOpenChange={setDownloadsOpen}
            downloads={downloads}
            onClear={clearDownloads}
            onOpen={openDownload}
          />

          <DropdownMenu open={zoomOpen} onOpenChange={setZoomOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="xs"
                className="min-w-11 tabular-nums text-[11px]"
                aria-label="缩放"
                title="缩放"
              >
                {Math.round(zoom * 100)}%
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem disabled={!activeTab} onSelect={() => applyZoom(zoom * 1.1)}>
                <ZoomIn className="size-3.5" />
                放大
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!activeTab} onSelect={() => applyZoom(zoom / 1.1)}>
                <ZoomOut className="size-3.5" />
                缩小
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!activeTab} onSelect={() => applyZoom(1)}>
                重置为 100%
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[10px] text-muted-foreground">预设</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={presetZoom === undefined ? '' : String(presetZoom)}
                onValueChange={(value) => applyZoom(Number(value))}
              >
                {ZOOM_PRESETS.map((preset) => (
                  <DropdownMenuRadioItem key={preset} value={String(preset)}>
                    {Math.round(preset * 100)}%
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="截图"
            title="截图"
            disabled={!activeTab}
            onClick={capture}
          >
            <Camera className="size-3" />
          </Button>
        </div>
      </div>

      {findOpen ? (
        <FindBar
          inputRef={findInputRef}
          query={findQuery}
          result={findResult}
          onChange={changeFindQuery}
          onStep={stepFind}
          onClose={closeFind}
        />
      ) : null}

      <div ref={contentRef} className="relative min-h-0 flex-1 bg-background" />
    </div>
  )
}
