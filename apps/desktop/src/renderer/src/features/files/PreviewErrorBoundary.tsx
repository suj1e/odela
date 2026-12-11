import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'

interface PreviewErrorBoundaryProps {
  children: ReactNode
}

interface PreviewErrorBoundaryState {
  error: Error | null
}

function PreviewErrorAlert({ message }: { message: string }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{t('panes.files.previewFailed', { message })}</AlertDescription>
    </Alert>
  )
}

export class PreviewErrorBoundary extends Component<
  PreviewErrorBoundaryProps,
  PreviewErrorBoundaryState
> {
  state: PreviewErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): PreviewErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('file preview failed', error, info.componentStack)
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="min-h-0 flex-1 overflow-auto surface-sunken p-6">
          <PreviewErrorAlert message={this.state.error.message} />
        </div>
      )
    }
    return this.props.children
  }
}
