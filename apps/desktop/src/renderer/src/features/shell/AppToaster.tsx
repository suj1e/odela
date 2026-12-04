import { Toaster } from '@/components/ui/sonner'

export function AppToaster(): React.JSX.Element {
  return (
    <Toaster
      position="top-center"
      offset={{ top: 48 }}
      visibleToasts={3}
      closeButton
    />
  )
}
