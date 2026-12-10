import type { ComponentProps } from 'react'
import { SessionView } from '@/features/chat/SessionView'
import { EmptyWorkspace } from '@/features/session/EmptyWorkspace'

type SessionViewProps = ComponentProps<typeof SessionView>

export function ChatPane({
  session,
  revision,
  onOpenFile,
  onSnapshot,
  onHostTitleChange,
  onNewSession
}: {
  session: SessionViewProps['session'] | null
  revision: number
  onOpenFile: SessionViewProps['onOpenFile']
  onSnapshot: SessionViewProps['onSnapshot']
  onHostTitleChange: SessionViewProps['onHostTitleChange']
  onNewSession: () => void
}): React.JSX.Element {
  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-transparent">
      {session ? (
        <SessionView
          key={`${session.id}-${revision}`}
          session={session}
          onOpenFile={onOpenFile}
          onSnapshot={onSnapshot}
          onHostTitleChange={onHostTitleChange}
        />
      ) : (
        <EmptyWorkspace onNewSession={onNewSession} />
      )}
    </section>
  )
}
