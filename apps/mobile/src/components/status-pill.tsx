import { Badge, BadgeText } from '@/components/ui/badge'
import { Box } from '@/components/ui/box'

const labels: Record<string, string> = {
  idle: 'Idle',
  working: 'Working',
  done: 'Done',
  blocked: 'Blocked',
  error: 'Error',
}

interface Tone {
  badge: string
  text: string
  dot: string
}

const idle: Tone = {
  badge: 'border-border bg-muted',
  text: 'text-muted-foreground',
  dot: 'bg-muted-foreground/70',
}

const tones: Record<string, Tone> = {
  idle,
  working: {
    badge: 'border-primary/25 bg-primary/10',
    text: 'text-primary',
    dot: 'bg-primary',
  },
  done: {
    badge: 'border-success/25 bg-success/10',
    text: 'text-success',
    dot: 'bg-success',
  },
  blocked: {
    badge: 'border-blocked/25 bg-blocked/10',
    text: 'text-blocked',
    dot: 'bg-blocked',
  },
  error: {
    badge: 'border-destructive/25 bg-destructive/10',
    text: 'text-destructive',
    dot: 'bg-destructive',
  },
}

export const StatusPill = ({ status }: { status: string }) => {
  const tone = tones[status] ?? idle
  return (
    <Badge
      variant="outline"
      className={`gap-1.5 rounded-full border px-2 py-0.5 ${tone.badge}`}
    >
      <Box className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
      <BadgeText
        className={`text-[11px] font-semibold normal-case tracking-normal ${tone.text}`}
      >
        {labels[status] ?? status}
      </BadgeText>
    </Badge>
  )
}
