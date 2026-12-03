import { Circle, Route } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

export function TodoCard({ phases }: { phases: string[] }): React.JSX.Element | null {
  const { t } = useTranslation()
  if (phases.length === 0) return null

  return (
    <Trace className="my-2">
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <Route />
            </TraceIcon>
            <TraceTitle>{t('chat.todo.plan')}</TraceTitle>
            <TraceDescription>{t('chat.todo.steps', { count: phases.length })}</TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {phases.map((phase) => (
              <TraceLine key={phase} status="pending">
                <TraceIcon>
                  <Circle />
                </TraceIcon>
                <TraceTitle>{phase}</TraceTitle>
              </TraceLine>
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
