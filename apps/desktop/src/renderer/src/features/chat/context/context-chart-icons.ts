import {
  Archive,
  Bot,
  Boxes,
  Brain,
  CircleDashed,
  FileOutput,
  FileText,
  Hammer,
  Layers,
  MessageSquare,
  MessagesSquare,
  ScrollText,
  Sparkles,
  Wrench,
  type LucideIcon
} from 'lucide-react'

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  'system-prompt': ScrollText,
  'system-tools': Wrench,
  'system-context': Layers,
  'instruction-files': FileText,
  skills: Sparkles,
  messages: MessagesSquare,
  'auto-compact-buffer': Archive,
  'auto-compact-buf': Archive,
  'built-in-tools': Wrench,
  'custom-tools': Boxes,
  'user-developer-messages': MessageSquare,
  'assistant-messages': Bot,
  'assistant-thinking': Brain,
  'tool-calls': Hammer,
  'tool-output': FileOutput,
  free: CircleDashed,
  'free-space': CircleDashed
}

export function contextCategoryIcon(id: string): LucideIcon {
  return CATEGORY_ICONS[id] ?? CircleDashed
}
