import { CircleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'
import type { Bot } from '@shared/protocol'
import { describeBridgeError } from '@/bridge/desktop-bridge'
import type { DeleteOutcome } from '@/state/app-store'

interface DeleteBotDialogProps {
  open: boolean
  bot: Bot | null
  online: boolean
  onOpenChange: (open: boolean) => void
  onDelete: (id: string) => Promise<DeleteOutcome>
  onDeleted: (bot: Bot, outcome: DeleteOutcome) => void
  activeButtonRef?: RefObject<HTMLButtonElement | null>
  newButtonRef?: RefObject<HTMLButtonElement | null>
}

export function DeleteBotDialog({
  open,
  bot,
  online,
  onOpenChange,
  onDelete,
  onDeleted,
  activeButtonRef,
  newButtonRef,
}: DeleteBotDialogProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const deletedRef = useRef(false)

  useEffect(() => {
    setPending(false)
    setError(null)
    deletedRef.current = false
  }, [bot?.id, open])

  if (!bot) return null

  const confirm = async () => {
    if (pending || !online) return
    setPending(true)
    setError(null)
    try {
      const outcome = await onDelete(bot.id)
      deletedRef.current = true
      onOpenChange(false)
      onDeleted(bot, outcome)
    } catch (cause) {
      setError(`删除失败：${describeBridgeError(cause)}。请重试。`)
    } finally {
      setPending(false)
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && pending) return
        onOpenChange(next)
      }}
    >
      <AlertDialogContent
        className="sm:max-w-sm"
        onCloseAutoFocus={(event) => {
          if (!deletedRef.current) return
          event.preventDefault()
          const active = activeButtonRef?.current
          const target = active?.isConnected ? active : newButtonRef?.current
          target?.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>删除 {bot.name}？</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2">
              <p>删除后会停止并关闭它的 hc 终端，并从列表中移除全部消息记录。</p>
              <p>目录 {bot.workspace} 也会被删除，此操作不可恢复。</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        {!online ? (
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden="true" />
            <AlertDescription>无法连接 odela，请稍后重试。</AlertDescription>
          </Alert>
        ) : null}
        {error ? (
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending} autoFocus>
            取消
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending || !online}
            onClick={(event) => {
              event.preventDefault()
              void confirm()
            }}
          >
            {pending ? <Spinner aria-label="正在删除 Bot" /> : null}
            删除 Bot
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
