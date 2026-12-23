import { useEffect, useRef, useState } from 'react'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { SidebarProvider } from '@/components/ui/sidebar'
import { toast } from 'sonner'
import type { Bot } from '@shared/protocol'
import { ChatPane } from '@/features/chat/chat-pane'
import { BotSidebar } from '@/features/bots/bot-sidebar'
import { DeleteBotDialog } from '@/features/bots/delete-bot-dialog'
import { NewBotDialog } from '@/features/bots/new-bot-dialog'
import { SettingsDialog } from '@/features/settings/settings-dialog'
import type { AppStore, DeleteOutcome } from '@/state/app-store'
import { useAppStore } from '@/state/use-app-store'

export default function App({ store }: { store: AppStore }) {
  const state = useAppStore(store)
  const [newOpen, setNewOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Bot | null>(null)
  const activeBotButtonRef = useRef<HTMLButtonElement>(null)
  const newBotButtonRef = useRef<HTMLButtonElement>(null)
  const online = state.connection.state === 'connected'

  useEffect(() => {
    store.start()
    return () => store.stop()
  }, [store])

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      <TooltipProvider>
        <div className="app-shell flex h-screen w-full overflow-hidden bg-background text-foreground">
          <SidebarProvider className="h-full min-h-0 w-full">
            <BotSidebar
              bots={state.bots}
              loading={state.loading}
              loadError={state.loadError}
              selectedBotId={state.selectedBotId}
              online={online}
              onSelect={(id) => store.selectBot(id)}
              onNew={() => setNewOpen(true)}
              onRequestDelete={(bot) => setDeleteTarget(bot)}
              onOpenSettings={() => setSettingsOpen(true)}
              newButtonRef={newBotButtonRef}
              activeButtonRef={activeBotButtonRef}
            />
            <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
              <ChatPane
                state={state}
                online={online}
                onNewBot={() => setNewOpen(true)}
                onRetryConnection={() => store.reconnect()}
                onRetryLoad={() => void store.refreshAll()}
                onRetryMessages={(botId) => void store.refreshMessages(botId)}
                onSendMessage={(botId, text) => store.sendMessage(botId, text)}
                onAnswerQuestion={(botId, messageId, text) =>
                  store.answerQuestion(botId, messageId, text)
                }
                onAttach={() => toast('附件功能将在 M2 支持')}
              />
            </main>
          </SidebarProvider>

          <NewBotDialog
            open={newOpen}
            online={online}
            config={state.config}
            onOpenChange={setNewOpen}
            onEnsureConfig={() => void store.loadConfig()}
            onSuggest={(input) => store.suggestBot(input)}
            onCreate={(input) => store.createBot(input)}
            onCreated={(bot) => toast.success(`已创建 ${bot.name}`)}
          />

          <DeleteBotDialog
            open={deleteTarget !== null}
            bot={deleteTarget}
            online={online}
            onOpenChange={(open) => {
              if (!open) setDeleteTarget(null)
            }}
            onDelete={(id) => store.deleteBot(id)}
            onDeleted={(bot, outcome: DeleteOutcome) => {
              if (outcome === 'deleted') toast.success(`已删除 ${bot.name}`)
              else toast('Bot 已不存在')
            }}
            activeButtonRef={activeBotButtonRef}
            newButtonRef={newBotButtonRef}
          />

          <SettingsDialog
            open={settingsOpen}
            config={state.config}
            configLoading={state.configLoading}
            configError={state.configError}
            onOpenChange={setSettingsOpen}
            onLoadConfig={(force) => store.loadConfig(force)}
            desktopInfo={() => store.desktopInfo()}
          />

          <Toaster theme="dark" position="bottom-center" />
        </div>
      </TooltipProvider>
    </ThemeProvider>
  )
}
