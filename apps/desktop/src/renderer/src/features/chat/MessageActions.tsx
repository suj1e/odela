import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MessageFooter } from '@/components/ui/message'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'

export function MessageActions({
  text,
  user
}: {
  text: string
  user: boolean
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timeout)
  }, [copied])

  function copy(): void {
    void navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => undefined)
  }

  if (!text.trim()) return null

  return (
    <MessageFooter className={user ? undefined : 'px-0'}>
      <MessageAction
        label={copied ? t('chat.actions.copied') : t('chat.actions.copy')}
        onClick={copy}
      >
        {copied ? <Check /> : <Copy />}
      </MessageAction>
    </MessageFooter>
  )
}

function MessageAction({
  label,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <p>{label}</p>
      </TooltipContent>
    </Tooltip>
  )
}
