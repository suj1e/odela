import type { WorkspaceSessionEntry, WorkspaceSessionTree } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Marker, MarkerContent } from '@/components/ui/marker'

export function CheckpointBar({
  tree,
  onRestore
}: {
  tree: WorkspaceSessionTree | null
  onRestore: (entry: WorkspaceSessionEntry) => void
}): React.JSX.Element | null {
  if (!tree || tree.entries.length === 0) return null
  const leaf = tree.leafId
  const entry = [...tree.entries].reverse().find((item) => item.id !== leaf)
  if (!entry) return null

  return (
    <Marker variant="separator" className="mx-0 my-1">
      <MarkerContent className="inline-flex items-center gap-2">
        <span className="truncate">{entry.label ?? entry.kind}</span>
        <Button
          size="xs"
          variant="outline"
          aria-label={`Restore to ${entry.label ?? entry.kind}`}
          onClick={() => onRestore(entry)}
        >
          Restore
        </Button>
      </MarkerContent>
    </Marker>
  )
}
