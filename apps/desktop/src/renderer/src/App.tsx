import { useCallback, useEffect, useRef, useState } from 'react'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { SidebarProvider } from '@/components/ui/sidebar'
import { toast } from 'sonner'
import type { SearchHit } from '@shared/protocol'
import { ChatPane } from '@/features/chat/chat-pane'
import { BotSidebar } from '@/features/bots/bot-sidebar'
import { DeleteBotDialog } from '@/features/bots/delete-bot-dialog'
import { EditBotDialog } from '@/features/bots/edit-bot-dialog'
import { NewBotDialog } from '@/features/bots/new-bot-dialog'
import { SettingsDialog } from '@/features/settings/settings-dialog'
import type { AppStore, DeleteOutcome } from '@/state/app-store'
import { useAppStore } from '@/state/use-app-store'

export default function App({ store }: { store: AppStore }) {
  const state = useAppStore(store)
  const [newOpen, setNewOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [editTarget, setEditTarget] = useState<string | null>(null)
  const activeBotButtonRef = useRef<HTMLButtonElement>(null)
  const newBotButtonRef = useRef<HTMLButtonElement>(null)
  const lastSettingsTick = useRef(state.openSettingsTick)
  const lastUpdaterStatus = useRef(state.updater?.status ?? null)
  const online = state.connection.state === 'connected'
  const deleteBot = deleteTarget ? state.bots.find((bot) => bot.id === deleteTarget) ?? null : null
  const editBot = editTarget ? state.bots.find((bot) => bot.id === editTarget) ?? null : null

  useEffect(() => {
    store.start()
    return () => store.stop()
  }, [store])

  useEffect(() => {
    const onFocus = () => store.setWindowFocus(true)
    const onBlur = () => store.setWindowFocus(false)
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    store.setWindowFocus(document.hasFocus())
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [store])

  useEffect(() => {
    const previous = lastUpdaterStatus.current
    lastUpdaterStatus.current = state.updater?.status ?? null
    if (state.updater?.status === 'downloaded' && previous !== 'downloaded') {
      toast(`更新 v${state.updater.availableVersion ?? ''} 已下载，可在 Settings 中重启安装`)
    }
  }, [state.updater])

  useEffect(() => {
    if (state.openSettingsTick === lastSettingsTick.current) return
    lastSettingsTick.current = state.openSettingsTick
    setSettingsOpen(true)
  }, [state.openSettingsTick])

  useEffect(() => {
    if (deleteTarget && !deleteBot) setDeleteTarget(null)
    if (editTarget && !editBot) setEditTarget(null)
  }, [deleteTarget, deleteBot, editTarget, editBot])

  const handlePickSearchMessage = useCallback(
    async (hit: SearchHit) => store.jumpToMessage(hit.botId, hit.message.id),
    [store],
  )
  const handleRetryJump = useCallback(() => store.retryJump(), [store])
  const handleClearHighlight = useCallback(() => store.clearHighlight(), [store])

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
              search={state.search}
              onSelect={(id) => store.selectBot(id)}
              onNew={() => setNewOpen(true)}
              onRequestDelete={(bot) => setDeleteTarget(bot.id)}
              onOpenSettings={() => setSettingsOpen(true)}
              onSearch={(query) => void store.search(query)}
              onClearSearch={() => store.clearSearch()}
              onPickSearchBot={(bot) => store.selectBot(bot.id)}
              onPickSearchMessage={handlePickSearchMessage}
              onRetryJump={handleRetryJump}
              newButtonRef={newBotButtonRef}
              activeButtonRef={activeBotButtonRef}
            />
            <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
              <ChatPane
                state={state}
                online={online}
                onNewBot={() => setNewOpen(true)}
                onEditBot={(bot) => setEditTarget(bot.id)}
                onRetryConnection={() => store.reconnect()}
                onRetryLoad={() => void store.refreshAll()}
                onRetryMessages={(botId) => void store.refreshMessages(botId)}
                onSendMessage={(botId, text, attachmentIds) =>
                  store.sendMessage(botId, text, attachmentIds)
                }
                onAnswerQuestion={(botId, messageId, text, attachmentIds) =>
                  store.answerQuestion(botId, messageId, text, attachmentIds)
                }
                onPickAttachments={(botId, maxCount) => store.pickAttachments(botId, maxCount)}
                onDiscardAttachment={(botId, attachmentId) =>
                  store.discardAttachment(botId, attachmentId)
                }
                onOpenAttachment={(input) => store.openAttachment(input)}
                onRevealAttachment={(input) => store.revealAttachment(input)}
                onClearHighlight={handleClearHighlight}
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

          <EditBotDialog
            open={editBot !== null}
            bot={editBot}
            online={online}
            onOpenChange={(open) => {
              if (!open) setEditTarget(null)
            }}
            onUpdate={(input) => store.updateBot(input)}
            onUpdated={(bot) => toast.success(`已更新 ${bot.name}`)}
          />

          <DeleteBotDialog
            open={deleteBot !== null}
            bot={deleteBot}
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
            preferences={state.preferences}
            preferencesLoading={state.preferencesLoading}
            preferencesError={state.preferencesError}
            capabilities={state.capabilities}
            herdrStatus={state.herdrStatus}
            updater={state.updater}
            onOpenChange={setSettingsOpen}
            onLoadConfig={(force) => store.loadConfig(force)}
            onLoadPreferences={() => store.loadPreferences()}
            onLoadCapabilities={() => store.loadCapabilities()}
            onLoadUpdaterState={() => store.loadUpdaterState()}
            onUpdatePreferences={(patch) => store.updatePreferences(patch)}
            onUpdaterCheck={() => store.updaterCheck()}
            onUpdaterDownload={() => store.updaterDownload()}
            onUpdaterInstall={() => store.updaterInstall()}
            onUpdaterOpenDownloadPage={() => store.updaterOpenDownloadPage()}
            onOpenNotificationSettings={() => store.openNotificationSettings()}
            desktopInfo={() => store.desktopInfo()}
          />

          <Toaster theme="dark" position="bottom-center" />
        </div>
      </TooltipProvider>
    </ThemeProvider>
  )
}
