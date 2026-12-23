import { PlusIcon, SearchIcon, SettingsIcon, Trash2Icon, XIcon } from 'lucide-react'
import { useState, type Ref } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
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
import type { Bot } from '@shared/protocol'
import { filterBots, summaryOf } from '@/state/selectors'
import { BlobAvatar } from './blob-avatar'

interface BotSidebarProps {
  bots: Bot[]
  loading: boolean
  loadError: string | null
  selectedBotId: string | null
  online: boolean
  onSelect: (id: string) => void
  onNew: () => void
  onRequestDelete: (bot: Bot) => void
  onOpenSettings: () => void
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
  onSelect,
  onNew,
  onRequestDelete,
  onOpenSettings,
  newButtonRef,
  activeButtonRef,
}: BotSidebarProps) {
  const [query, setQuery] = useState('')
  const filtered = filterBots(bots, query)
  const empty = bots.length === 0

  return (
    <Sidebar collapsible="none" className="h-full border-r border-sidebar-border">
      <SidebarHeader className="gap-2.5 px-3 pt-3.5 pb-2.5">
        <div className="flex items-center gap-2">
          <InputGroup className="h-9 flex-1 rounded-xl">
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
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

      <SidebarContent className="gap-0 overflow-y-auto px-2 pb-2.5">
        {loading && empty ? (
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
        ) : filtered.length === 0 ? (
          <Empty className="gap-2 p-4">
            <EmptyHeader className="gap-1">
              <EmptyTitle>没有找到匹配的 Bot</EmptyTitle>
            </EmptyHeader>
            <Button type="button" variant="link" size="sm" onClick={() => setQuery('')}>
              清除搜索
            </Button>
          </Empty>
        ) : (
          <SidebarMenu aria-label="Bot 列表" className="gap-0.5">
            {filtered.map((bot) => {
              const active = bot.id === selectedBotId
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
                    <BlobAvatar color={bot.color} seed={bot.id} className="size-9 shrink-0" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                      <span className="truncate text-sm leading-snug font-semibold">{bot.name}</span>
                      <span className="truncate text-xs leading-snug font-normal text-muted-foreground">
                        {summaryOf(bot)}
                      </span>
                    </span>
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
    </Sidebar>
  )
}
