import type {
  ForwardRefExoticComponent,
  LazyExoticComponent,
  RefAttributes
} from 'react'
import type { ContextVisualId } from '@shared/settings'

export type ContextVisualKind = Exclude<ContextVisualId, 'none'>

export interface ContextVisualProps {
  percent: number
  used?: number
  limit?: number
  model?: string
  thinking?: string
}

export interface ContextVisualHandle {
  pulse: (strength?: number) => void
}

export type ContextVisualComponent = ForwardRefExoticComponent<
  ContextVisualProps & RefAttributes<ContextVisualHandle>
>

export type LazyContextVisualComponent = LazyExoticComponent<ContextVisualComponent>

export interface ContextVisualDefinition {
  id: ContextVisualKind
  labelKey: string
  dialogWidth: number
  slotWidth: number
  load: () => Promise<{ default: ContextVisualComponent }>
}
