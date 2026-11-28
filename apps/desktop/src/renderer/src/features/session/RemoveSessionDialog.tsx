import type { SessionSummary } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

export function RemoveSessionDialog({
  open,
  session,
  onOpenChange,
  onRemove
}: {
  open: boolean
  session: SessionSummary | null
  onOpenChange: (open: boolean) => void
  onRemove: () => void
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>移除会话</DialogTitle>
          <DialogDescription>
            {session ? `移除「${session.title || session.cwd}」？` : ''}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="destructive" onClick={onRemove}>
            移除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
