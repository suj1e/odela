import { PlusIcon, SearchIcon, SettingsIcon, Trash2Icon, XIcon } from 'lucide-react'
import { useEffect, useRef, useState, type Ref } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command } from '@/components/ui/command'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Bot, SearchHit } from '@shared/protocol'
import type { SearchState } from '@/state/app-reducer'
import { formatUnreadCount, summaryOf } from '@/state/selectors'
import { BlobAvatar } from './blob-avatar'
import { BotSearchResults } from './bot-search-results'

interface BotSidebarProps {
  bots: Bot[]
  loading: boolean
  loadError: string | null
  selectedBotId: string | null
  online: boolean
  search: SearchState
  onSelect: (id: string) => void
  onNew: () => void
  onRequestDelete: (bot: Bot) => void
  onOpenSettings: () => void
  onSearch: (query: string) => void
  onClearSearch: () => void
  onPickSearchBot: (bot: Bot) => void
  onPickSearchMessage: (hit: SearchHit) => Promise<boolean>
  onRetryJump: () => Promise<boolean>
  newButtonRef?: Ref<HTMLButtonElement>
  activeButtonRef?: Ref<HTMLButtonElement>
}

function LoadingRows() {
  return (
    <div className="flex flex-col gap-1 px-2" aria-hidden="true">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center gap-2.5 rounded-xl p-2.5">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function BotSidebar({
  bots,
  loading,
  loadError,
  selectedBotId,
  online,
  search,
  onSelect,
  onNew,
  onRequestDelete,
  onOpenSettings,
  onSearch,
  onClearSearch,
  onPickSearchBot,
  onPickSearchMessage,
  onRetryJump,
  newButtonRef,
  activeButtonRef,
}: BotSidebarProps) {
  const [query, setQuery] = useState('')
  const searchRef = useRef(onSearch)
  const clearRef = useRef(onClearSearch)
  searchRef.current = onSearch
  clearRef.current = onClearSearch
  const trimmedQuery = query.trim()
  const searching = trimmedQuery.length > 0
  const empty = bots.length === 0

  useEffect(() => {
    if (!searching) {
      clearRef.current()
      return
    }
    const timer = setTimeout(() => searchRef.current(trimmedQuery), 200)
    return () => clearTimeout(timer)
  }, [trimmedQuery, searching])

  const pickBot = (bot: Bot) => {
    setQuery('')
    onPickSearchBot(bot)
  }

  const pickMessage = async (hit: SearchHit) => {
    if (search.jumpLoading) return
    const ok = await onPickSearchMessage(hit)
    if (ok) setQuery('')
  }

  return (
    <Sidebar collapsible="none" className="h-full border-r border-sidebar-border">
      <Command
        shouldFilter={false}
        className="flex h-full min-h-0 flex-1 flex-col gap-0 rounded-none bg-transparent p-0 text-inherit"
      >
        <SidebarHeader className="gap-2.5 px-3 pt-3.5 pb-2.5">
          <div className="flex items-center gap-2">
            <InputGroup className="h-9 flex-1 rounded-xl">
              <InputGroupAddon>
                <SearchIcon aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && query) {
                    event.preventDefault()
                    setQuery('')
                  }
                }}
                placeholder="搜索 Bot"
                aria-label="搜索 Bot"
                spellCheck={false}
              />
              {query ? (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton size="icon-xs" aria-label="清除搜索" onClick={() => setQuery('')}>
                    <XIcon aria-hidden="true" />
                  </InputGroupButton>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  ref={newButtonRef}
                  type="button"
                  size="icon"
                  variant="secondary"
                  className="rounded-full"
                  aria-label="新建 Bot"
                  disabled={!online}
                  onClick={onNew}
                >
                  <PlusIcon aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">新建 Bot</TooltipContent>
            </Tooltip>
          </div>
        </SidebarHeader>

        <SidebarContent className="min-h-0 flex-1 gap-0 overflow-y-auto px-2 pb-2.5">
          {searching ? (
            <BotSearchResults
              bots={bots}
              search={search}
              onPickBot={pickBot}
              onPickMessage={(hit) => void pickMessage(hit)}
              onRetrySearch={() => onSearch(trimmedQuery)}
              onRetryJump={() => void onRetryJump()}
              onClear={() => setQuery('')}
            />
          ) : loading && empty ? (
            <LoadingRows />
          ) : loadError && empty ? (
            <Empty className="gap-2 p-4">
              <EmptyHeader className="gap-1">
                <EmptyTitle>无法加载 Bot</EmptyTitle>
                <EmptyDescription>连接 daemon 后重试。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : empty ? (
            <Empty className="gap-2 p-4">
              <EmptyHeader className="gap-1">
                <EmptyTitle>还没有 Bot</EmptyTitle>
              </EmptyHeader>
              <Button type="button" variant="link" size="sm" disabled={!online} onClick={onNew}>
                新建一个 Bot
              </Button>
            </Empty>
          ) : (
            <SidebarMenu aria-label="Bot 列表" className="gap-0.5">
              {bots.map((bot) => {
                const active = bot.id === selectedBotId
                const showUnread = !active && bot.unread_count > 0
                const hasStatus =
                  bot.status === 'working' || bot.status === 'blocked' || bot.status === 'error'
                return (
                  <SidebarMenuItem key={bot.id}>
                    <SidebarMenuButton
                      ref={active ? activeButtonRef : undefined}
                      size="lg"
                      isActive={active}
                      onClick={() => onSelect(bot.id)}
                      aria-current={active ? 'true' : undefined}
                      data-bot-id={bot.id}
                      className="h-auto gap-2.5 rounded-xl px-2.5 py-2 pr-9"
                    >
                      <BlobAvatar
                        color={bot.color}
                        avatar={bot.avatar}
                        seed={bot.id}
                        className="size-9 shrink-0"
                      />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                        <span className="truncate text-sm leading-snug font-semibold">{bot.name}</span>
                        <span className="truncate text-xs leading-snug font-normal text-muted-foreground">
                          {summaryOf(bot)}
                        </span>
                      </span>
                      {hasStatus || showUnread ? (
                        <span className="flex shrink-0 items-center gap-1.5">
                          {bot.status === 'working' ? (
                            <span className="inline-flex shrink-0 items-center">
                              <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
                              <span className="sr-only">Drafting</span>
                            </span>
                          ) : bot.status === 'blocked' || bot.status === 'error' ? (
                            <Badge variant="destructive" className="shrink-0">
                              {bot.status === 'blocked' ? '已阻塞' : '出错'}
                            </Badge>
                          ) : null}
                          {showUnread ? (
                            <Badge
                              variant="default"
                              className="h-5 min-w-5 justify-center rounded-full px-1.5 text-xs"
                            >
                              <span aria-hidden="true">{formatUnreadCount(bot.unread_count)}</span>
                              <span className="sr-only">未读 {bot.unread_count} 条</span>
                            </Badge>
                          ) : null}
                        </span>
                      ) : null}
                    </SidebarMenuButton>
                    <SidebarMenuAction
                      showOnHover
                      aria-label={`删除 ${bot.name}`}
                      disabled={!online}
                      onClick={(event) => {
                        event.stopPropagation()
                        onRequestDelete(bot)
                      }}
                      className="top-1/2 right-1.5 size-7 -translate-y-1/2 rounded-lg"
                    >
                      <Trash2Icon aria-hidden="true" />
                    </SidebarMenuAction>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          )}
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border px-3 py-2.5">
          <SidebarMenu className="gap-0">
            <SidebarMenuItem>
              <SidebarMenuButton
                size="sm"
                onClick={onOpenSettings}
                aria-label="打开设置"
                className="h-8 w-fit gap-2 rounded-lg px-2"
              >
                <SettingsIcon aria-hidden="true" />
                <span>Settings</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Command>
    </Sidebar>
  )
}
