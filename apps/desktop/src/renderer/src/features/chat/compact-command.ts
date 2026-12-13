export interface CompactCommand {
  instructions?: string
}

export function parseCompactCommand(text: string): CompactCommand | null {
  const match = /^\/compact(?:\s+([\s\S]*))?$/.exec(text.trim())
  if (!match) return null
  const instructions = match[1]?.trim()
  return instructions ? { instructions } : {}
}
