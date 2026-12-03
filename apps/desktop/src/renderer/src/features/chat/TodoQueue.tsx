import { Circle, CircleCheck, CircleDot, CircleSlash, ListChecks, ListTodo } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceTool } from '@shared/protocol'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'abandoned'

export interface TodoTask {
  content: string
  status: TodoStatus
}

export interface TodoPhase {
  name: string
  tasks: TodoTask[]
}

export function isTodoTool(tool: WorkspaceTool): boolean {
  return tool.name === 'todo' || tool.name === 'writeTodos'
}

export function todoPhasesFromTool(tool: WorkspaceTool): TodoPhase[] | null {
  if (!isTodoTool(tool)) return null
  const payload = tool.result ?? tool.partialResult
  if (!asRecord(payload) || !asRecord(payload.details)) return null
  if (!Array.isArray(payload.details.phases)) return null

  const phases: TodoPhase[] = []
  for (const value of payload.details.phases) {
    if (!asRecord(value) || typeof value.name !== 'string' || !Array.isArray(value.tasks)) {
      continue
    }
    const tasks: TodoTask[] = []
    for (const task of value.tasks) {
      if (!asRecord(task) || typeof task.content !== 'string') continue
      if (!isStatus(task.status)) continue
      tasks.push({ content: task.content, status: task.status })
    }
    phases.push({ name: value.name, tasks })
  }
  return phases
}

export function TodoQueue({
  phases,
  streaming
}: {
  phases: TodoPhase[]
  streaming: boolean
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const tasks = phases.flatMap((phase) => phase.tasks)
  if (tasks.length === 0) return null

  const pending = tasks.filter((task) => task.status === 'pending' || task.status === 'in_progress')
  const completed = tasks.filter((task) => task.status === 'completed')
  const abandoned = tasks.filter((task) => task.status === 'abandoned')

  return (
    <Trace>
      {pending.length > 0 ? (
        <QueueGroup
          icon={<ListTodo />}
          title={t('chat.todoQueue.todo', { count: pending.length })}
          tasks={pending}
          streaming={streaming}
        />
      ) : null}
      {completed.length > 0 ? (
        <QueueGroup
          icon={<ListChecks />}
          title={t('chat.todoQueue.completed', { count: completed.length })}
          tasks={completed}
          streaming={streaming}
        />
      ) : null}
      {abandoned.length > 0 ? (
        <QueueGroup
          icon={<CircleSlash />}
          title={t('chat.todoQueue.abandoned', { count: abandoned.length })}
          tasks={abandoned}
          streaming={streaming}
        />
      ) : null}
    </Trace>
  )
}

function QueueGroup({
  icon,
  title,
  tasks,
  streaming
}: {
  icon: React.ReactNode
  title: string
  tasks: TodoTask[]
  streaming: boolean
}): React.JSX.Element {
  return (
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>{icon}</TraceIcon>
          <TraceTitle>{title}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace>
          {tasks.map((task) => (
            <TodoLine key={task.content} task={task} streaming={streaming} />
          ))}
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

function TodoLine({ task, streaming }: { task: TodoTask; streaming: boolean }): React.JSX.Element {
  return (
    <TraceLine status={streaming && task.status === 'in_progress' ? 'running' : undefined}>
      <TraceIcon>
        {task.status === 'completed' ? (
          <CircleCheck />
        ) : task.status === 'in_progress' ? (
          <CircleDot />
        ) : task.status === 'abandoned' ? (
          <CircleSlash />
        ) : (
          <Circle />
        )}
      </TraceIcon>
      <TraceTitle>{task.content}</TraceTitle>
    </TraceLine>
  )
}

function asRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isStatus(value: unknown): value is TodoStatus {
  return value === 'pending' || value === 'in_progress' || value === 'completed' || value === 'abandoned'
}
