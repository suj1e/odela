import type { BotStatus } from '@shared/protocol'

export type BotStatusTone = 'brand' | 'muted' | 'destructive'

export interface BotStatusPresentation {
  label: string
  tone: BotStatusTone
}

const STATUS_PRESENTATION: Record<BotStatus, BotStatusPresentation> = {
  working: { label: '任务进行中', tone: 'brand' },
  idle: { label: '空闲', tone: 'muted' },
  done: { label: '已完成', tone: 'brand' },
  blocked: { label: '已阻塞', tone: 'destructive' },
  error: { label: '出错', tone: 'destructive' },
}

const NO_STATUS: BotStatusPresentation = { label: '暂无状态', tone: 'muted' }

/** 把 OSC 7501 五态（或 null）映射到头部状态文案与语义色调，不伪造状态。 */
export function botStatusPresentation(status: BotStatus | null): BotStatusPresentation {
  return status ? STATUS_PRESENTATION[status] : NO_STATUS
}
