import { OceanBackdrop } from '@/features/background/OceanBackdrop'
import { useSettings } from '@/features/settings/SettingsContext'

// The composer and its controls should not fire stones while typing.
const EMPTY_SESSION_IGNORE = 'form,.chat-composer'

export function SessionEmptyBackdrop(): React.JSX.Element | null {
  const { settings } = useSettings()
  if (settings.emptySessionEffect === 'none') return null
  if (settings.background.mode !== 'native') return null
  return <OceanBackdrop ignoreSelector={EMPTY_SESSION_IGNORE} />
}
