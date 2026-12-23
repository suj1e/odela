import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Bot, BotSuggestion, CreateBotInput, DaemonConfig, SuggestBotInput } from '@shared/protocol'
import { NewBotForm } from './new-bot-form'

interface NewBotDialogProps {
  open: boolean
  online: boolean
  config: DaemonConfig | null
  onOpenChange: (open: boolean) => void
  onEnsureConfig: () => void
  onSuggest: (input: SuggestBotInput) => Promise<BotSuggestion>
  onCreate: (input: CreateBotInput) => Promise<Bot>
  onCreated: (bot: Bot) => void
}

export function NewBotDialog({
  open,
  online,
  config,
  onOpenChange,
  onEnsureConfig,
  onSuggest,
  onCreate,
  onCreated,
}: NewBotDialogProps) {
  const [busy, setBusy] = useState(false)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>新建 Bot</DialogTitle>
          <DialogDescription className="sr-only">创建后会立即拉起它的终端。</DialogDescription>
        </DialogHeader>
        <NewBotForm
          online={online}
          config={config}
          onEnsureConfig={onEnsureConfig}
          onSuggest={onSuggest}
          onCreate={onCreate}
          onCreated={onCreated}
          onBusyChange={setBusy}
          close={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
