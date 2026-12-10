import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'
import { ContextVisualFallback } from '../ContextVisualFallback'
import type { ContextVisualHandle, ContextVisualProps } from '../types'
import { createGlassOrbScene, type GlassOrbScene } from './scene'
import './glass-orb.css'

export default forwardRef<ContextVisualHandle, ContextVisualProps>(function GlassOrbVisual(
  { percent },
  ref
): React.JSX.Element {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<GlassOrbScene | null>(null)
  const initialPercent = useRef(percent)
  const [failed, setFailed] = useState(false)

  useImperativeHandle(
    ref,
    () => ({
      pulse: (strength = 1) => sceneRef.current?.pulse(strength)
    }),
    []
  )

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    let scene: GlassOrbScene
    try {
      scene = createGlassOrbScene(canvas, initialPercent.current, () => {
        sceneRef.current?.destroy()
        sceneRef.current = null
        setFailed(true)
      })
    } catch (error) {
      console.warn('[context-visual] WebGL unavailable', error)
      setFailed(true)
      return
    }

    sceneRef.current = scene
    const resize = (): void => {
      scene.resize(container.clientWidth, container.clientHeight)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    resize()

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMotion = (): void => scene.setReducedMotion(motion.matches)
    onMotion()
    motion.addEventListener('change', onMotion)

    return () => {
      observer.disconnect()
      motion.removeEventListener('change', onMotion)
      sceneRef.current = null
      scene.destroy()
    }
  }, [])

  useEffect(() => {
    sceneRef.current?.setPercent(percent)
  }, [percent])

  if (failed) return <ContextVisualFallback percent={percent} />

  return (
    <div
      ref={containerRef}
      className="orb-visual"
      aria-hidden="true"
      onPointerEnter={() => sceneRef.current?.setHover(true)}
      onPointerLeave={() => {
        sceneRef.current?.setHover(false)
        sceneRef.current?.setPointer(0)
      }}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        sceneRef.current?.setPointer(((event.clientX - rect.left) / rect.width - 0.5) * 2)
      }}
      onPointerDown={(event) => {
        if (event.button === 0) sceneRef.current?.pulse(1)
      }}
    >
      <canvas ref={canvasRef} className="orb-canvas" />
      <span className="orb-stage-label">{t('chat.context.visual.level')}</span>
      <span className="orb-stage-hint">{t('chat.context.visual.hint')}</span>
    </div>
  )
})
