import type { ReactNode } from 'react'

import { Box } from '@/components/ui/box'
import { HStack } from '@/components/ui/hstack'
import { Text } from '@/components/ui/text'
import { RetryButton } from './buttons'

interface ErrorNoticeProps {
  message: string
  title?: string
  icon?: ReactNode
  onRetry?: () => void
}

export function ErrorNotice({
  message,
  title = 'Something went wrong',
  icon,
  onRetry,
}: ErrorNoticeProps) {
  return (
    <Box
      accessibilityLiveRegion="polite"
      className="gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5"
    >
      <HStack className="items-center gap-2">
        {icon}
        <Text className="flex-1 text-[13px] font-semibold text-destructive">{title}</Text>
      </HStack>
      <Text selectable className="text-xs leading-4 text-muted-foreground">
        {message}
      </Text>
      {onRetry ? <RetryButton onPress={onRetry} /> : null}
    </Box>
  )
}
