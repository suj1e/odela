import { ShieldCheck } from 'lucide-react'
import type { WorkspaceUiAnswer, WorkspaceUiRequest } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'

export function ApprovalItem({
  request,
  onAnswer
}: {
  request: WorkspaceUiRequest
  onAnswer: (value: WorkspaceUiAnswer) => void
}): React.JSX.Element {
  return (
    <Item variant="outline" size="sm" className="my-1">
      <ItemMedia variant="icon">
        <ShieldCheck />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{request.title}</ItemTitle>
        <ItemDescription>{request.message ?? '允许继续执行这个操作。'}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          size="sm"
          variant="outline"
          aria-label={`拒绝 ${request.title}`}
          onClick={() => onAnswer({ confirmed: false })}
        >
          拒绝
        </Button>
        <Button
          size="sm"
          aria-label={`允许 ${request.title}`}
          onClick={() => onAnswer({ confirmed: true })}
        >
          允许
        </Button>
      </ItemActions>
    </Item>
  )
}
