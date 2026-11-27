import { useEffect, useState } from 'react'
import {
  ArrowUp,
  Command,
  Folder,
  Globe2,
  MessageSquare,
  Paperclip,
  PanelRight,
  Plus,
  Search,
  Settings2,
  Sparkles,
  TerminalSquare
} from 'lucide-react'
import type { AppStatus, SessionSummary } from '@shared/ipc'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { BrowserPane } from '@/features/browser/BrowserPane'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea
} from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Message, MessageContent } from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport
} from '@/components/ui/message-scroller'
import { TooltipProvider } from '@/components/ui/tooltip'

const initialStatus: AppStatus = { core: 'connecting', version: '0.1.0' }

const navigation = [
  { label: '聊天', icon: MessageSquare, active: true },
  { label: '文件', icon: Folder },
  { label: '浏览器', icon: Globe2 },
  { label: '终端', icon: TerminalSquare }
]

export function App(): React.JSX.Element {
  const [status, setStatus] = useState<AppStatus>(initialStatus)
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [draft, setDraft] = useState('')
  const [rightOpen, setRightOpen] = useState(true)
  const [rightTab, setRightTab] = useState<'browser' | 'files' | 'terminal'>('browser')

  useEffect(() => {
    void window.odela.app.getStatus().then(setStatus)
    return window.odela.app.onStatus(setStatus)
  }, [])

  useEffect(() => {
    if (status.core !== 'connected') return
    let cancelled = false
    void window.odela.core
      .listSessions()
      .then((next) => {
        if (!cancelled) setSessions(next)
      })
      .catch((error: unknown) => {
        console.error('list sessions failed', error)
      })
    return () => {
      cancelled = true
    }
  }, [status.core])

  return (
    <TooltipProvider>
      <main
        className={`grid h-full ${
          rightOpen
            ? 'grid-cols-[232px_minmax(0,1fr)_420px]'
            : 'grid-cols-[232px_minmax(0,1fr)]'
        } bg-background text-foreground`}
      >
        <aside className="flex min-h-0 flex-col border-r border-border bg-sidebar">
          <div className="flex items-center gap-2 px-4 pt-4 pb-3 text-sm font-semibold tracking-tight">
            <span className="size-2 rounded-full bg-emerald-400" />
            odela
            <Badge variant="secondary" className="ml-auto text-[10px]">
              local
            </Badge>
          </div>

          <div className="px-3">
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-full justify-start gap-2 text-muted-foreground"
            >
              <Search className="size-3.5" />
              搜索
              <Kbd className="ml-auto">⌘K</Kbd>
            </Button>
          </div>

          <nav className="mt-3 grid gap-0.5 px-2" aria-label="主导航">
            {navigation.map(({ label, icon: Icon, active }) => (
              <Button
                key={label}
                variant={active ? 'secondary' : 'ghost'}
                size="sm"
                className="h-8 justify-start gap-2 px-2 text-sm"
              >
                <Icon className="size-3.5" />
                {label}
              </Button>
            ))}
          </nav>

          <div className="mt-5 flex items-center justify-between px-4 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            <span>Projects</span>
            <Button variant="ghost" size="icon-sm" aria-label="添加项目">
              <Plus className="size-3.5" />
            </Button>
          </div>
          <div className="mt-1 grid gap-0.5 px-2">
            {['odela', 'website', 'releases'].map((project) => (
              <Button
                key={project}
                variant="ghost"
                size="sm"
                className="h-8 justify-start gap-2 px-2 font-normal text-muted-foreground"
              >
                <Folder className="size-3.5" />
                {project}
              </Button>
            ))}
          </div>

          <div className="mt-auto border-t border-border p-2">
            <Button variant="ghost" size="sm" className="h-8 w-full justify-start gap-2 px-2">
              <Settings2 className="size-3.5" />
              设置
            </Button>
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-6">
            <div className="min-w-0">
              <p className="text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
                Local workspace
              </p>
              <h1 className="truncate text-sm font-semibold tracking-tight">odela</h1>
            </div>
            <Badge
              variant={status.core === 'connected' ? 'default' : 'secondary'}
              className="ml-auto"
            >
              core: {status.core}
            </Badge>
            <Badge variant="outline">{sessions.length} sessions</Badge>
            <Button
              variant={rightOpen ? 'secondary' : 'ghost'}
              size="icon-sm"
              aria-label="切换右栏"
              onClick={() => setRightOpen((open) => !open)}
            >
              <PanelRight className="size-4" />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="命令面板">
              <Command className="size-4" />
            </Button>
          </header>

          <div className="flex min-h-0 flex-1 flex-col">
            <MessageScrollerProvider autoScroll>
              <MessageScroller>
                <MessageScrollerViewport>
                  <MessageScrollerContent className="px-8 py-8">
                    <MessageScrollerItem messageId="welcome">
                      <Message align="start">
                        <MessageContent>
                          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                            <Sparkles className="size-3.5" />
                            odela
                          </div>
                          <Bubble variant="ghost">
                            <BubbleContent>
                              <p className="max-w-2xl">
                                Electron 主进程已经接上 core。下一步是会话事件、工具卡和审批。
                              </p>
                              <p className="mt-2 text-xs text-muted-foreground">
                                Status: {status.core}
                                {status.error ? ` · ${status.error}` : ''}
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>

                    <MessageScrollerItem messageId="user-example" scrollAnchor>
                      <Message align="end">
                        <MessageContent>
                          <Bubble variant="muted" align="end">
                            <BubbleContent>把当前 workspace 接上 Electron。</BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </MessageScrollerProvider>

            <div className="shrink-0 px-8 pb-6">
              <InputGroup className="min-h-24 items-end rounded-xl bg-card p-2">
                <InputGroupTextarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="给 agent 发消息…"
                  className="min-h-16 text-sm"
                />
                <InputGroupAddon align="block-end" className="gap-1">
                  <InputGroupButton size="icon-sm" aria-label="附件">
                    <Paperclip className="size-4" />
                  </InputGroupButton>
                  <InputGroupButton size="sm" className="ml-auto gap-1.5">
                    <span className="text-xs text-muted-foreground">OMP</span>
                    <Kbd>⌘↵</Kbd>
                  </InputGroupButton>
                  <InputGroupButton size="icon-sm" aria-label="发送" disabled={!draft.trim()}>
                    <ArrowUp className="size-4" />
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </div>
          </div>
        </section>

        {rightOpen ? (
          <aside className="flex min-h-0 min-w-0 flex-col border-l border-border bg-background">
            <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border px-2">
              {[
                { id: 'browser' as const, label: 'Browser', icon: Globe2 },
                { id: 'files' as const, label: 'Files', icon: Folder },
                { id: 'terminal' as const, label: 'Terminal', icon: TerminalSquare }
              ].map(({ id, label, icon: Icon }) => (
                <Button
                  key={id}
                  variant={rightTab === id ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-7 gap-1.5 px-2 text-xs"
                  onClick={() => setRightTab(id)}
                >
                  <Icon className="size-3.5" />
                  {label}
                </Button>
              ))}
            </div>
            <div className="relative min-h-0 flex-1">
              <div className={rightTab === 'browser' ? 'h-full' : 'hidden'}>
                <BrowserPane active={rightTab === 'browser'} />
              </div>
              {rightTab !== 'browser' ? (
                <div className="p-4 text-sm text-muted-foreground">
                  {rightTab === 'files' ? 'Files pane comes next.' : 'Terminal pane comes next.'}
                </div>
              ) : null}
            </div>
          </aside>
        ) : null}
      </main>
    </TooltipProvider>
  )
}
