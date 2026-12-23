import { CircleAlertIcon, PencilIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import type { Attachment, Bot } from '@shared/protocol'
import type { AppState } from '@/state/app-reducer'
import type { AnswerOutcome } from '@/state/app-store'
import { selectedBot, selectedMessages } from '@/state/selectors'
import { BlobAvatar } from '@/features/bots/blob-avatar'
import { Composer } from './composer'
import { ConnectionBanner } from './connection-banner'
import { MessageList } from './message-list'

interface ChatPaneProps {
  state: AppState
  online: boolean
  onNewBot: () => void
  onEditBot: (bot: Bot) => void
  onRetryConnection: () => Promise<void>
  onRetryLoad: () => void
  onRetryMessages: (botId: string) => void
  onSendMessage: (botId: string, text: string, attachmentIds: string[]) => Promise<void>
  onAnswerQuestion: (
    botId: string,
    messageId: string,
    text: string,
    attachmentIds: string[],
  ) => Promise<AnswerOutcome>
  onPickAttachments: (botId: string, maxCount: number) => Promise<Attachment[]>
  onDiscardAttachment: (botId: string, attachmentId: string) => Promise<void>
  onOpenAttachment: (input: { botId: string; attachmentId: string; name: string }) => Promise<void>
  onRevealAttachment: (input: { botId: string; attachmentId: string; name: string }) => Promise<void>
  onClearHighlight: () => void
}

function ChatSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-6 py-4" aria-hidden="true">
      <Skeleton className="h-14 w-3/5 rounded-xl" />
      <Skeleton className="ml-auto h-10 w-1/2 rounded-xl" />
      <Skeleton className="h-14 w-2/3 rounded-xl" />
    </div>
  )
}

export function ChatPane({
  state,
  online,
  onNewBot,
  onEditBot,
  onRetryConnection,
  onRetryLoad,
  onRetryMessages,
  onSendMessage,
  onAnswerQuestion,
  onPickAttachments,
  onDiscardAttachment,
  onOpenAttachment,
  onRevealAttachment,
  onClearHighlight,
}: ChatPaneProps) {
  const bot = selectedBot(state)
  const messages = selectedMessages(state)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<{ botId: string; text: string } | null>(null)
  const clearHighlightRef = useRef(onClearHighlight)
  clearHighlightRef.current = onClearHighlight

  useEffect(() => {
    setNotice(null)
  }, [bot?.id])

  useEffect(() => {
    if (!state.highlight) return
    const timer = setTimeout(() => clearHighlightRef.current(), 1500)
    return () => clearTimeout(timer)
  }, [state.highlight])

  const connectionBanner = (
    <ConnectionBanner connection={state.connection} startup={!state.loaded} onRetry={onRetryConnection} />
  )

  const loadErrorAlert =
    state.loadError && state.connection.state === 'connected' && !state.loading ? (
      <div className="px-6 pt-4">
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>无法加载 Bot 列表</AlertTitle>
          <AlertDescription>{state.loadError}</AlertDescription>
          <AlertAction>
            <Button type="button" variant="outline" size="xs" onClick={onRetryLoad}>
              重试
            </Button>
          </AlertAction>
        </Alert>
      </div>
    ) : null

  if (!bot) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {state.connection.state !== 'connected' && state.connection.state !== 'connecting'
          ? connectionBanner
          : null}
        {loadErrorAlert}
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          {state.loading && !state.loadError ? (
            <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner aria-label="正在连接 odela" />
              <span>正在连接 odela…</span>
            </div>
          ) : state.loadError && state.bots.length === 0 ? (
            <Empty className="border-0 p-6">
              <EmptyHeader>
                <EmptyTitle>无法加载 Bot</EmptyTitle>
                <EmptyDescription>请检查连接后重试。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : state.bots.length === 0 ? (
            <Empty className="border-0 p-6">
              <EmptyHeader>
                <EmptyTitle>还没有 Bot</EmptyTitle>
                <EmptyDescription>新建一个 Bot，它会有自己的名字、头像和工作目录。</EmptyDescription>
              </EmptyHeader>
              <Button type="button" disabled={!online} onClick={onNewBot}>
                新建 Bot
              </Button>
            </Empty>
          ) : (
            <Empty className="border-0 p-6">
              <EmptyHeader>
                <EmptyTitle>选择一个 Bot 开始对话</EmptyTitle>
                <EmptyDescription>从左侧列表里挑一个 Bot，给它交代点事情。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </div>
    )
  }

  const messagesLoading = state.messagesLoading[bot.id] === true
  const messageLoadError = state.messageLoadErrors[bot.id]
  const draft = drafts[bot.id] ?? ''

  const handleAnswer = async (
    messageId: string,
    text: string,
    attachmentIds: string[],
  ): Promise<AnswerOutcome> => {
    const outcome = await onAnswerQuestion(bot.id, messageId, text, attachmentIds)
    if (outcome.status === 'already_answered') {
      toast('该问题已被回复')
    } else if (outcome.status === 'stale') {
      setNotice({ botId: bot.id, text: outcome.notice })
    }
    return outcome
  }

  const showEmptyConversation =
    messages.length === 0 && !messagesLoading && !messageLoadError && bot.status !== 'working'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {state.connection.state !== 'connected' && state.connection.state !== 'connecting'
        ? connectionBanner
        : null}
      {loadErrorAlert}
      <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4">
        <div aria-hidden="true" />
        <div className="flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5">
          <BlobAvatar color={bot.color} avatar={bot.avatar} seed={bot.id} className="size-6 shrink-0" />
          <span className="truncate text-sm font-semibold">{bot.name}</span>
        </div>
        <div className="justify-self-end">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`编辑 ${bot.name}`}
            disabled={!online}
            onClick={() => onEditBot(bot)}
          >
            <PencilIcon aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        {notice && notice.botId === bot.id ? (
          <div className="px-6 pt-2">
            <Alert>
              <AlertTitle>{notice.text}</AlertTitle>
              <AlertAction>
                <Button type="button" variant="ghost" size="xs" onClick={() => setNotice(null)}>
                  关闭
                </Button>
              </AlertAction>
            </Alert>
          </div>
        ) : null}
        {messageLoadError ? (
          <div className="px-6 pt-2">
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden="true" />
              <AlertTitle>消息加载失败</AlertTitle>
              <AlertDescription>{messageLoadError}</AlertDescription>
              <AlertAction>
                <Button type="button" variant="outline" size="xs" onClick={() => onRetryMessages(bot.id)}>
                  重试
                </Button>
              </AlertAction>
            </Alert>
          </div>
        ) : null}

        {messagesLoading && messages.length === 0 ? (
          <ChatSkeleton />
        ) : showEmptyConversation ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <Empty className="border-0 p-6">
              <EmptyHeader>
                <EmptyTitle>给 {bot.name} 发第一条消息，开始交代任务。</EmptyTitle>
              </EmptyHeader>
            </Empty>
          </div>
        ) : (
          <MessageList
            bot={bot}
            messages={messages}
            online={online}
            highlightMessageId={
              state.highlight && state.highlight.botId === bot.id ? state.highlight.messageId : null
            }
            onAnswer={handleAnswer}
            onPickAttachments={onPickAttachments}
            onDiscardAttachment={onDiscardAttachment}
            onOpenAttachment={onOpenAttachment}
            onRevealAttachment={onRevealAttachment}
          />
        )}
      </div>

      <Composer
        key={bot.id}
        botId={bot.id}
        botName={bot.name}
        disabled={!online}
        value={draft}
        onChange={(value) => setDrafts((prev) => ({ ...prev, [bot.id]: value }))}
        onPickAttachments={onPickAttachments}
        onDiscardAttachment={onDiscardAttachment}
        onSend={(text, attachmentIds) => onSendMessage(bot.id, text, attachmentIds)}
      />
    </div>
  )
}
