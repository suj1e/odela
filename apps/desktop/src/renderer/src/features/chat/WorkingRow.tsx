import { Loader2 } from 'lucide-react'
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

export function WorkingRow({ label }: { label: string }): React.JSX.Element {
  return (
    <Trace className="mx-5 mb-1">
      <TraceLine status="running">
        <TraceIcon>
          <Loader2 className="animate-spin" />
        </TraceIcon>
        <TraceTitle>{label}</TraceTitle>
      </TraceLine>
    </Trace>
  )
}
