import { ChevronDown, ChevronUp, Download, ExternalLink, History, Search, X } from 'lucide-react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  BrowserDownload,
  BrowserFindResult,
  BrowserHistoryEntry
} from '@shared/browser'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'
import { Empty, EmptyTitle } from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from '@/components/ui/input-group'
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatBytes } from '@/lib/format'

const DOWNLOAD_STATE_KEY: Record<BrowserDownload['state'], string> = {
  progressing: 'panes.browser.downloadState.progressing',
  completed: 'panes.browser.downloadState.completed',
  cancelled: 'panes.browser.downloadState.cancelled',
  interrupted: 'panes.browser.downloadState.interrupted'
}



export function HistoryPopover({
  open,
  onOpenChange,
  entries,
  onClear,
  onOpen
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  entries: BrowserHistoryEntry[]
  onClear: () => void
  onOpen: (entry: BrowserHistoryEntry) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Hint label={t('panes.browser.history')}>
        <span className="inline-flex">
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('panes.browser.history')}
            >
              <History />
            </Button>
          </PopoverTrigger>
        </span>
      </Hint>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="text-xs font-medium">{t('panes.browser.history')}</span>
          <Button variant="ghost" size="xs" disabled={entries.length === 0} onClick={onClear}>
            {t('panes.browser.clear')}
          </Button>
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {entries.length === 0 ? (
            <Empty className="gap-1 border-0 p-4 md:p-4">
              <EmptyTitle className="text-xs font-normal text-muted-foreground">
                {t('panes.browser.noHistory')}
              </EmptyTitle>
            </Empty>
          ) : (
            entries.map((entry) => (
              <Button
                key={`${entry.url}-${entry.visitedAt}`}
                type="button"
                variant="ghost"
                className="h-auto w-full flex-col items-start gap-0.5 rounded-sm px-2 py-1.5 text-left font-normal hover:bg-accent"
                onClick={() => onOpen(entry)}
              >
                <span className="w-full truncate text-xs">{entry.title}</span>
                <span className="w-full truncate text-[10px] text-muted-foreground">
                  {entry.url}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {new Date(entry.visitedAt).toLocaleString()}
                </span>
              </Button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function DownloadsPopover({
  open,
  onOpenChange,
  downloads,
  onClear,
  onOpen
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  downloads: BrowserDownload[]
  onClear: () => void
  onOpen: (id: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Hint label={t('panes.browser.downloads')}>
        <span className="inline-flex">
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              className="relative"
              aria-label={t('panes.browser.downloads')}
            >
              <Download />
              {downloads.length > 0 ? (
                <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-primary" />
              ) : null}
            </Button>
          </PopoverTrigger>
        </span>
      </Hint>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="text-xs font-medium">{t('panes.browser.downloads')}</span>
          <Button variant="ghost" size="xs" disabled={downloads.length === 0} onClick={onClear}>
            {t('panes.browser.clear')}
          </Button>
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {downloads.length === 0 ? (
            <Empty className="gap-1 border-0 p-4 md:p-4">
              <EmptyTitle className="text-xs font-normal text-muted-foreground">
                {t('panes.browser.noDownloads')}
              </EmptyTitle>
            </Empty>
          ) : (
            downloads.map((item) => (
              <Item key={item.id} size="sm" className="flex-nowrap items-start rounded-sm">
                <ItemContent>
                  <Hint label={item.filename}>
                    <ItemTitle className="text-xs">{item.filename}</ItemTitle>
                  </Hint>
                  <ItemDescription className="text-[10px]">
                    {t(DOWNLOAD_STATE_KEY[item.state])}
                    {item.state === 'progressing'
                      ? ` · ${formatBytes(item.receivedBytes)} / ${formatBytes(item.totalBytes)}`
                      : item.totalBytes > 0
                        ? ` · ${formatBytes(item.totalBytes)}`
                        : ''}
                  </ItemDescription>
                  <Hint label={item.path}>
                    <ItemDescription className="text-[10px]">{item.path}</ItemDescription>
                  </Hint>
                </ItemContent>
                <ItemActions>
                  <Hint label={t('panes.browser.open')}>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t('panes.browser.open')}
                      disabled={item.state !== 'completed'}
                      onClick={() => onOpen(item.id)}
                    >
                      <ExternalLink />
                    </Button>
                  </Hint>
                </ItemActions>
              </Item>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function FindBar({
  inputRef,
  query,
  result,
  onChange,
  onStep,
  onClose
}: {
  inputRef: RefObject<HTMLInputElement | null>
  query: string
  result: BrowserFindResult | null
  onChange: (value: string) => void
  onStep: (forward: boolean) => void
  onClose: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const total = result?.matches.length ?? 0
  const active = result && result.activeMatch >= 0 ? result.activeMatch + 1 : 0

  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border px-2">
      <InputGroup className="h-7">
        <InputGroupAddon align="inline-start">
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          ref={inputRef}
          value={query}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onStep(!event.shiftKey)
            } else if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
            }
          }}
          placeholder={t('panes.browser.find')}
          className="text-xs"
          aria-label={t('panes.browser.find')}
        />
        <InputGroupText className="min-w-16 justify-center text-[11px] tabular-nums">
          {active}/{total}
        </InputGroupText>
        <InputGroupAddon align="inline-end" className="gap-0">
          <InputGroupButton
            size="icon-xs"
            aria-label={t('panes.browser.previousMatch')}
            disabled={!query}
            onClick={() => onStep(false)}
          >
            <ChevronUp />
          </InputGroupButton>
          <InputGroupButton
            size="icon-xs"
            aria-label={t('panes.browser.nextMatch')}
            disabled={!query}
            onClick={() => onStep(true)}
          >
            <ChevronDown />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t('panes.browser.closeFind')}
        onClick={onClose}
      >
        <X />
      </Button>
    </div>
  )
}
