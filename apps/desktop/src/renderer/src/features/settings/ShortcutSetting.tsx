import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { useSettings } from './SettingsContext'
import { SettingsRow } from './SettingsRow'
import {
  DEFAULT_REASONING_SHORTCUT,
  displayShortcut,
  shortcutFromEvent
} from './shortcuts'

export function ShortcutSetting(): React.JSX.Element {
  const { t } = useTranslation()
  const { settings, set } = useSettings()
  const [capturing, setCapturing] = useState(false)
  const [invalid, setInvalid] = useState(false)

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>): void {
    if (!capturing) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') {
      setCapturing(false)
      setInvalid(false)
      return
    }
    const shortcut = shortcutFromEvent(event.nativeEvent)
    if (!shortcut) {
      setInvalid(true)
      return
    }
    set('reasoningShortcut', shortcut)
    setCapturing(false)
    setInvalid(false)
  }

  return (
    <SettingsRow
      title={t('settings.shortcuts.reasoning.title')}
      description={t('settings.shortcuts.reasoning.description')}
    >
      <div className="flex flex-col items-end gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t('settings.shortcuts.reasoning.aria')}
          onClick={() => {
            setCapturing(true)
            setInvalid(false)
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setCapturing(false)}
        >
          {capturing ? (
            <span className="text-xs text-muted-foreground">
              {t('settings.shortcuts.reasoning.press')}
            </span>
          ) : (
            <Kbd>{displayShortcut(settings.reasoningShortcut)}</Kbd>
          )}
        </Button>
        {settings.reasoningShortcut !== DEFAULT_REASONING_SHORTCUT ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => set('reasoningShortcut', DEFAULT_REASONING_SHORTCUT)}
          >
            {t('settings.shortcuts.reasoning.reset')}
          </Button>
        ) : null}
        {invalid ? (
          <p className="text-xs text-destructive" role="alert">
            {t('settings.shortcuts.reasoning.invalid')}
          </p>
        ) : null}
      </div>
    </SettingsRow>
  )
}
