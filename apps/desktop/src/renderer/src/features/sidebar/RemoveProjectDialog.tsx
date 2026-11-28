import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

export function RemoveProjectDialog({
  open,
  name,
  count,
  onOpenChange,
  onRemove
}: {
  open: boolean
  name: string
  count: number
  onOpenChange: (open: boolean) => void
  onRemove: () => void
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>移除文件夹</DialogTitle>
          <DialogDescription>
            移除「{name}」及其下 {count} 个会话？此操作会删除这些会话记录。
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
