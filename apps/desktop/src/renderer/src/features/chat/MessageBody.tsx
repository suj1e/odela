import { cjk } from '@streamdown/cjk'
import { code } from '@streamdown/code'
import { math } from '@streamdown/math'
import { mermaid } from '@streamdown/mermaid'
import { Streamdown } from 'streamdown'
import type { WorkspaceMessage, WorkspaceSubagent, WorkspaceTool } from '@shared/protocol'
import { Bubble, BubbleContent, BubbleGroup } from '@/components/ui/bubble'
import { InlineCitations } from './InlineCitation'
import { MessageActions } from './MessageActions'
import { TodoQueue, isTodoTool, todoPhasesFromTool } from './TodoQueue'
import { SubagentCard } from './SubagentCard'
import { SourcesBlock } from './SourcesBlock'
import { ThinkingBlock } from './ThinkingBlock'
import { ChainOfThought } from './ChainOfThought'

export function MessageBody({
  message,
  tools,
  subagents,
  running,
  thinkingDuration,
  sessionId,
  onEdit
}: {
  message: WorkspaceMessage
  tools: Record<string, WorkspaceTool>
  subagents: WorkspaceSubagent[]
  running: boolean
  thinkingDuration?: number
  sessionId: string
  onEdit?: (text: string) => void
}): React.JSX.Element {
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
  const linkedSubagents = toolItems.flatMap((tool) =>
    (subagentsByTool.get(tool.id) ?? []).map((subagent) => ({ tool, subagent }))
  )
  const linkedToolIds = new Set(linkedSubagents.map(({ tool }) => tool.id))
  const chainTools = (todoPhases ? toolItems.filter((tool) => !isTodoTool(tool)) : toolItems).filter(
    (tool) => !linkedToolIds.has(tool.id)
  )
  const answering = parts.some((part) => part.type === 'text' && Boolean(part.text?.trim()))
  const textParts = parts.filter((part) => part.type === 'text')
  const messageText = textParts.map((part) => part.text ?? '').join('\n\n').trim()

  return (
    <>
      {parts
        .filter((part) => part.type === 'thinking')
        .map((part) => (
          <ThinkingBlock
            key={part.id}
            text={part.text ?? ''}
            running={running && !answering}
            duration={thinkingDuration}
          />
        ))}
      {linkedSubagents.map(({ subagent }) => (
        <SubagentCard key={subagent.id} sessionId={sessionId} subagent={subagent} />
      ))}
      {todoPhases ? <TodoQueue phases={todoPhases} streaming={running} /> : null}
      {chainTools.length > 0 ? (
        <ChainOfThought
          key={`chain-${message.id}`}
          tools={chainTools}
          running={running}
          answering={answering}
        />
      ) : null}
      {textParts.length > 0 ? (
        <BubbleGroup className="w-full">
          {textParts.map((part, index) => (
            <Bubble
              key={part.id}
              variant={user ? 'muted' : 'ghost'}
              align={user ? 'end' : 'start'}
              className={user ? undefined : 'w-full'}
            >
              <BubbleContent className={user ? 'w-fit max-w-full whitespace-pre-wrap' : 'w-full'}>
                {user ? (
                  part.text
                ) : (
                  <Streamdown plugins={{ cjk, code, math, mermaid }}>{part.text ?? ''}</Streamdown>
                )}
                {!user && index === textParts.length - 1 && sources.length > 0 ? (
                  <InlineCitations sources={sources} />
                ) : null}
              </BubbleContent>
            </Bubble>
          ))}
        </BubbleGroup>
      ) : null}
      {!user && sources.length > 0 ? <SourcesBlock sources={sources} /> : null}
      <MessageActions text={messageText} user={user} {...(user && onEdit ? { onEdit } : {})} />
    </>
  )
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
