import { useMemo } from 'react'
import { FileCode2, FileText } from 'lucide-react'
import { cjk } from '@streamdown/cjk'
import { code } from '@streamdown/code'
import { mermaid } from '@streamdown/mermaid'
import { Streamdown, type Components } from 'streamdown'
import type { WorkspaceMessage, WorkspaceSubagent, WorkspaceTool } from '@shared/protocol'
import { Bubble, BubbleContent, BubbleGroup } from '@/components/ui/bubble'
import {
  Attachment,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle
} from '@/components/ui/attachment'
import { InlineCitations } from './InlineCitation'
import { MessageActions } from './MessageActions'
import { TodoQueue, isTodoTool, todoPhasesFromTool, type TodoPhase } from './TodoQueue'
import { SubagentCard } from './SubagentCard'
import { SourcesBlock } from './SourcesBlock'
import { ThinkingBlock } from './ThinkingBlock'
import { ChainOfThought } from './ChainOfThought'
import { ToolSteps } from './ChainOfThought'
import { ChatTable } from './ChatTable'
import { UserMessageText } from './UserMessageText'
import { WaitingDots } from './WaitingDots'
import { RichImage } from './RichImage'
import { mathPlugin } from '@/lib/streamdown-math'
import { useSettings } from '@/features/settings/SettingsContext'
import { FileInlineCode } from './FileInlineCode'
import { formatBytes } from '@/lib/format'
import { splitPromptAttachments, type DisplayAttachment } from './prompt-attachments'

type MessagePart = NonNullable<WorkspaceMessage['parts']>[number]

type MessageSegment =
  | { kind: 'thinking'; part: MessagePart }
  | { kind: 'images'; parts: MessagePart[] }
  | { kind: 'tools'; tools: WorkspaceTool[] }
  | { kind: 'subagents'; entries: Array<{ tool: WorkspaceTool; subagent: WorkspaceSubagent }> }
  | { kind: 'todo'; phases: TodoPhase[] }

export function MessageBody({
  message,
  tools,
  subagents,
  running,
  streamingText,
  streamingThinking = false,
  waitingForNextStep = false,
  showActions = false,
  thinkingDuration,
  sessionId,
  fileRoot,
  onOpenFile
}: {
  message: WorkspaceMessage
  tools: Record<string, WorkspaceTool>
  subagents: WorkspaceSubagent[]
  running: boolean
  streamingText: boolean
  streamingThinking?: boolean
  waitingForNextStep?: boolean
  showActions?: boolean
  thinkingDuration?: number
  sessionId: string
  fileRoot?: string
  onOpenFile?: (path: string) => void
}): React.JSX.Element {
  const { settings } = useSettings()
  const components = useMemo<Components>(
    () => ({
      table: ChatTable,
      inlineCode: (props) => (
        <FileInlineCode {...props} root={fileRoot} onOpenFile={onOpenFile} />
      )
    }),
    [fileRoot, onOpenFile]
  )
  const user = message.role === 'user'
  const parts = message.parts ?? []
  const sources = message.sources?.length ? message.sources : sourcesFromTools(parts, tools)
  const toolIds = parts
    .filter((part) => part.type === 'tool' && part.toolCallId)
    .map((part) => part.toolCallId as string)
  const toolItems = toolIds.map((id) => tools[id]).filter((tool): tool is WorkspaceTool => Boolean(tool))
  const todoPhases = [...toolItems].reverse().map(todoPhasesFromTool).find((phases) => phases?.length) ?? null
  const subagentsByTool = new Map<string, WorkspaceSubagent[]>()
  for (const subagent of subagents) {
    const key = subagent.parentToolId ?? subagent.parentToolCallId
    if (!key) continue
    const linked = subagentsByTool.get(key) ?? []
    linked.push(subagent)
    subagentsByTool.set(key, linked)
  }
  const thinkingParts = parts.filter((part) => part.type === 'thinking')
  const textParts = parts.filter((part) => part.type === 'text')
  const lastThinkingId = thinkingParts.at(-1)?.id
  const lastTextId = textParts.at(-1)?.id
  const messageText = textParts.map((part) => part.text ?? '').join('\n\n').trim()
  const actionText = user ? splitPromptAttachments(messageText).text : messageText
  const segments = buildSegments(parts, tools, subagentsByTool, todoPhases)

  return (
    <>
      {segments.map((segment) => {
        switch (segment.kind) {
          case 'thinking':
            return (
              <ThinkingBlock
                key={segment.part.id}
                text={segment.part.text ?? ''}
                running={running && streamingThinking && segment.part.id === lastThinkingId}
                streaming={streamingThinking && segment.part.id === lastThinkingId}
                duration={thinkingDuration}
              />
            )
          case 'subagents':
            return segment.entries.map(({ subagent }) => (
              <SubagentCard key={subagent.id} sessionId={sessionId} subagent={subagent} />
            ))
          case 'todo':
            return <TodoQueue key="todo" phases={segment.phases} streaming={running} />
          case 'images':
            return (
              <div key={`images-${segment.parts[0]?.id ?? message.id}`} className="flex flex-wrap gap-2">
                {segment.parts.map((part) =>
                  part.image ? (
                    <RichImage key={part.id} image={part.image} />
                  ) : null
                )}
              </div>
            )
          case 'tools':
            return settings.groupResearch ? (
              <ChainOfThought
                key={`chain-${segment.tools[0]?.id ?? message.id}`}
                tools={segment.tools}
              />
            ) : (
              <ToolSteps
                key={`tools-${segment.tools[0]?.id ?? message.id}`}
                tools={segment.tools}
              />
            )
        }
      })}
      {textParts.length > 0 ? (
        <BubbleGroup className="w-full">
          {textParts.map((part) => (
            <Bubble
              key={part.id}
              id={user ? undefined : `assistant-text-${message.id}-${part.id}`}
              variant={user ? 'muted' : 'ghost'}
              align={user ? 'end' : 'start'}
              className={user ? undefined : 'w-full'}
            >
              <BubbleContent className={user ? 'w-fit max-w-full whitespace-pre-wrap' : 'w-full'}>
                {user ? (
                  <UserMessageContent text={part.text ?? ''} />
                ) : (
                  <Streamdown
                    components={components}
                    plugins={{ cjk, code, math: mathPlugin, mermaid }}
                    data-streaming-caret={streamingText && part.id === lastTextId ? '' : undefined}
                  >
                    {part.text ?? ''}
                  </Streamdown>
                )}
                {!user && part.id === lastTextId && sources.length > 0 ? (
                  <InlineCitations sources={sources} />
                ) : null}
              </BubbleContent>
            </Bubble>
          ))}
        </BubbleGroup>
      ) : null}
      {!user && sources.length > 0 ? <SourcesBlock sources={sources} /> : null}
      {waitingForNextStep ? <WaitingDots /> : null}
      {user || showActions ? <MessageActions text={actionText} user={user} /> : null}
    </>
  )
}

function UserMessageContent({ text }: { text: string }): React.JSX.Element {
  const { text: displayText, attachments } = splitPromptAttachments(text)
  return (
    <>
      {displayText ? <UserMessageText text={displayText} /> : null}
      {attachments.length ? (
        <div className="mt-2 flex max-w-full flex-wrap gap-1.5">
          {attachments.map((attachment, index) => (
            <DisplayAttachmentChip
              key={`${attachment.name}-${index}`}
              attachment={attachment}
            />
          ))}
        </div>
      ) : null}
    </>
  )
}

function DisplayAttachmentChip({ attachment }: { attachment: DisplayAttachment }): React.JSX.Element {
  const pdf = attachment.mimeType === 'application/pdf'
  return (
    <Attachment orientation="horizontal" size="sm">
      <AttachmentMedia variant="icon">
        {pdf ? <FileText /> : <FileCode2 />}
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{attachment.name}</AttachmentTitle>
        <AttachmentDescription>
          {pdf ? 'PDF' : 'Text'}
          {attachment.size ? ` · ${formatBytes(attachment.size)}` : ''}
        </AttachmentDescription>
      </AttachmentContent>
    </Attachment>
  )
}

function buildSegments(
  parts: MessagePart[],
  tools: Record<string, WorkspaceTool>,
  subagentsByTool: Map<string, WorkspaceSubagent[]>,
  todoPhases: TodoPhase[] | null
): MessageSegment[] {
  const segments: MessageSegment[] = []
  let toolParts: WorkspaceTool[] = []
  let todoRendered = false

  const flushTools = (): void => {
    if (toolParts.length === 0) return
    segments.push({ kind: 'tools', tools: toolParts })
    toolParts = []
  }

  for (const part of parts) {
    if (part.type === 'text') continue
    if (part.type === 'thinking') {
      flushTools()
      segments.push({ kind: 'thinking', part })
      continue
    }
    if (part.type === 'image') {
      flushTools()
      const previous = segments.at(-1)
      if (previous?.kind === 'images') previous.parts.push(part)
      else segments.push({ kind: 'images', parts: [part] })
      continue
    }
    if (part.type !== 'tool' || !part.toolCallId) continue
    const tool = tools[part.toolCallId]
    if (!tool) continue

    if (todoPhases && isTodoTool(tool)) {
      flushTools()
      if (!todoRendered) {
        segments.push({ kind: 'todo', phases: todoPhases })
        todoRendered = true
      }
      continue
    }

    const linked = subagentsByTool.get(tool.id)
    if (linked?.length) {
      flushTools()
      segments.push({
        kind: 'subagents',
        entries: linked.map((subagent) => ({ tool, subagent }))
      })
      continue
    }

    toolParts.push(tool)
  }

  flushTools()
  if (todoPhases && !todoRendered) segments.push({ kind: 'todo', phases: todoPhases })
  return segments
}

function sourcesFromTools(
  parts: WorkspaceMessage['parts'],
  tools: Record<string, WorkspaceTool>
): NonNullable<WorkspaceMessage['sources']> {
  const sources: NonNullable<WorkspaceMessage['sources']> = []
  for (const part of parts) {
    if (part.type !== 'tool' || !part.toolCallId) continue
    const result = tools[part.toolCallId]?.result
    if (!result) continue
    const values = Array.isArray(result.sources) ? result.sources : []
    for (const value of values) {
      if (value && typeof value === 'object' && typeof value.url === 'string') {
        sources.push({
          url: value.url,
          title: typeof value.title === 'string' ? value.title : undefined
        })
      }
    }
    if (typeof result.url === 'string' && /^https?:\/\//.test(result.url)) {
      sources.push({ url: result.url })
    }
  }
  return sources
}
