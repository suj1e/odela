import { useCSSVariable } from 'uniwind'

export type ChatTokens = {
  foreground?: string
  mutedForeground?: string
  primary?: string
  primaryForeground?: string
  destructive?: string
  success?: string
  border?: string
  mutedSurface?: string
}

/**
 * Resolved token colors for native props that cannot take a className
 * (lucide icons, markdown style objects, ActivityIndicator, Switch).
 */
export const useChatTokens = (): ChatTokens => {
  const [
    foreground,
    mutedForeground,
    primary,
    primaryForeground,
    destructive,
    success,
    border,
    mutedSurface,
  ] = useCSSVariable([
    '--color-foreground',
    '--color-muted-foreground',
    '--color-primary',
    '--color-primary-foreground',
    '--color-destructive',
    '--color-success',
    '--color-border',
    '--color-muted',
  ])

  return {
    foreground: foreground as string | undefined,
    mutedForeground: mutedForeground as string | undefined,
    primary: primary as string | undefined,
    primaryForeground: primaryForeground as string | undefined,
    destructive: destructive as string | undefined,
    success: success as string | undefined,
    border: border as string | undefined,
    mutedSurface: mutedSurface as string | undefined,
  }
}
