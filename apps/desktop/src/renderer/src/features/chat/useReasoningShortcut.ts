import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { matchesShortcut } from '@/features/settings/shortcuts'

export function useReasoningShortcut({
  sessionId,
  enabled,
  shortcut
}: {
  sessionId: string
  enabled: boolean
  shortcut: string
}): void {
  const { t } = useTranslation()
  const busy = useRef(false)

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!enabled || event.repeat || event.defaultPrevented || event.isComposing) return
      if (!matchesShortcut(event, shortcut)) return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (!target?.closest('.chat-composer')) return
      if (target.tagName !== 'TEXTAREA' && !target.matches('[data-slot="input-group-control"]')) return
      event.preventDefault()
      if (busy.current) return
      busy.current = true
      void window.odela.core
        .sessionControl(sessionId, 'cycle-thinking')
        .then(() => toast.success(t('chat.thinking.shortcutCycled'), { duration: 1400 }))
        .catch((reason: unknown) =>
          toast.error(
            reason instanceof Error
              ? reason.message
              : t('chat.thinking.shortcutFailed')
          )
        )
        .finally(() => {
          busy.current = false
        })
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [enabled, sessionId, shortcut, t])
}
