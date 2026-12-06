import type { ComponentProps, ReactNode } from 'react'
import { RefreshCw } from 'lucide-react-native'

import { Button, ButtonText } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useIconColor } from './icon-color'

type ButtonVariant = ComponentProps<typeof Button>['variant']

interface ActionButtonProps
  extends Omit<ComponentProps<typeof Button>, 'children' | 'variant' | 'size'> {
  label: string
  loading?: boolean
  variant?: 'primary' | 'secondary'
  icon?: ReactNode
  className?: string
}

export function ActionButton({
  label,
  loading = false,
  variant = 'primary',
  icon,
  className = '',
  isDisabled,
  accessibilityLabel,
  ...props
}: ActionButtonProps) {
  const spinnerColor = useIconColor(
    variant === 'primary' ? 'text-primary-foreground' : 'text-foreground',
  )

  return (
    <Button
      variant={variant === 'primary' ? 'default' : 'outline'}
      size="lg"
      className={`min-h-12 rounded-xl data-[active=true]:scale-[0.98] ${className}`}
      isDisabled={Boolean(isDisabled) || loading}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(isDisabled) || loading, busy: loading }}
      {...props}
    >
      {loading ? (
        <Spinner size="small" color={spinnerColor} />
      ) : (
        <>
          {icon}
          <ButtonText className="text-[15px] font-semibold">{label}</ButtonText>
        </>
      )}
    </Button>
  )
}

interface IconButtonProps {
  label: string
  children: ReactNode
  onPress?: () => void
  variant?: ButtonVariant
  isDisabled?: boolean
  testID?: string
  className?: string
}

export function IconButton({
  label,
  children,
  onPress,
  variant = 'outline',
  isDisabled = false,
  testID,
  className = '',
}: IconButtonProps) {
  return (
    <Button
      variant={variant}
      size="icon"
      testID={testID}
      onPress={onPress}
      isDisabled={isDisabled}
      accessibilityLabel={label}
      className={`h-11 w-11 rounded-full p-0 data-[active=true]:scale-[0.94] ${className}`}
    >
      {children}
    </Button>
  )
}

interface RetryButtonProps {
  onPress: () => void
  label?: string
}

export function RetryButton({ onPress, label = 'Retry' }: RetryButtonProps) {
  const color = useIconColor('text-foreground')

  return (
    <Button
      variant="outline"
      size="sm"
      onPress={onPress}
      accessibilityLabel={label}
      hitSlop={8}
      className="mt-1 min-h-9 self-start rounded-full px-3.5"
    >
      <RefreshCw size={14} color={color} />
      <ButtonText className="text-xs font-semibold">{label}</ButtonText>
    </Button>
  )
}
