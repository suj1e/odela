import { useEffect } from 'react'
import { backgroundImageUrl } from '@shared/background'
import type { BackgroundSettings } from '@shared/settings'
import { useSettings } from '@/features/settings/SettingsContext'
import { ambientBackground } from './ambient'

function applyBackgroundVariables(background: BackgroundSettings): void {
  const root = document.documentElement
  root.dataset.backgroundMode = background.mode
  root.dataset.backgroundPreset = background.preset
  root.style.setProperty('--app-surface-opacity', `${background.surfaceOpacity}`)
  root.style.setProperty('--app-glass-blur', `${background.blur}px`)
  root.style.setProperty('--app-scrim-opacity', `${background.scrim / 100}`)
}

export function BackgroundLayer(): React.JSX.Element {
  const { settings } = useSettings()
  const background = settings.background
  const ambient = background.mode === 'ambient' ? ambientBackground(background.ambientId) : null
  const image = background.mode === 'image' ? background.image : null

  useEffect(() => {
    applyBackgroundVariables(background)
  }, [background])

  return (
    <div className="app-backdrop" aria-hidden="true">
      {image ? (
        <div
          className="app-backdrop-image"
          style={{
            backgroundImage: `url("${backgroundImageUrl(image)}")`,
            backgroundSize: image.fit,
            backgroundPosition: image.focal
          }}
        />
      ) : null}
      {ambient ? <div className="app-backdrop-ambient" style={{ background: ambient.css }} /> : null}
      <div className="app-backdrop-scrim" />
      <div className="app-backdrop-grain" />
    </div>
  )
}
