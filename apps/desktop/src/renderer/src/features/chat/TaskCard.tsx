import { Circle, CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'
import type { StepCollapseInteractionProps } from './useStepCollapse'

export type TaskStatus = 'running' | 'done' | 'error' | 'pending'

export interface TaskStep {
  title: string
  status: TaskStatus
}

export function TaskCard({
  title,
  status,
  steps,
  open,
  onOpenChange,
  interactionProps,
  children
}: {
  title: string
  status: TaskStatus
  steps: TaskStep[]
  open: boolean
  onOpenChange: (open: boolean) => void
  interactionProps?: StepCollapseInteractionProps
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <Trace>
      <TraceCollapsible open={open} onOpenChange={onOpenChange} {...interactionProps}>
        <TraceCollapsibleTrigger>
          <TraceLine
            status={
              status === 'running'
                ? 'running'
                : status === 'error'
                  ? 'error'
                  : status === 'pending'
                    ? 'pending'
                    : undefined
            }
          >
            <TraceIcon>
              {status === 'done' ? (
                <CircleCheck />
              ) : status === 'running' ? (
                <LoaderCircle className="animate-spin" />
              ) : status === 'error' ? (
                <CircleAlert />
              ) : (
                <Circle />
              )}
            </TraceIcon>
            <TraceTitle>{title}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="flex flex-col gap-2">
          {steps.length > 0 ? (
            <Trace>
              {steps.map((step, index) => (
                <TraceLine
                  key={`${index}-${step.title}`}
                  status={
                    step.status === 'running'
                      ? 'running'
                      : step.status === 'error'
                        ? 'error'
                        : step.status === 'pending'
                          ? 'pending'
                          : undefined
                  }
                >
                  <TraceIcon>
                    {step.status === 'done' ? (
                      <CircleCheck />
                    ) : step.status === 'running' ? (
                      <LoaderCircle className="animate-spin" />
                    ) : step.status === 'error' ? (
                      <CircleAlert />
                    ) : (
                      <Circle />
                    )}
                  </TraceIcon>
                  <TraceTitle>{step.title}</TraceTitle>
                </TraceLine>
              ))}
            </Trace>
          ) : null}
          {children}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
