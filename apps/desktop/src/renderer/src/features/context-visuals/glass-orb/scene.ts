import * as THREE from 'three'
import { createOrbObjects } from './orb-objects'
import { createBackdropTexture, createStudioEnvironmentTexture } from './textures'

export interface GlassOrbScene {
  setPercent: (percent: number) => void
  setReducedMotion: (reduced: boolean) => void
  setHover: (hovered: boolean) => void
  setPointer: (x: number) => void
  pulse: (strength?: number) => void
  resize: (width: number, height: number) => void
  destroy: () => void
}

export function createGlassOrbScene(
  canvas: HTMLCanvasElement,
  initialPercent: number,
  onUnavailable: () => void
): GlassOrbScene {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance'
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.setClearColor(0x06090b, 1)
  renderer.transmissionResolutionScale = 0.9
  renderer.localClippingEnabled = true

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x06090b)

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80)
  camera.position.set(1.15, 1.38, 9.4)
  camera.lookAt(0, -0.03, 0)

  const pmrem = new THREE.PMREMGenerator(renderer)
  const studioTexture = createStudioEnvironmentTexture()
  studioTexture.mapping = THREE.EquirectangularReflectionMapping
  studioTexture.colorSpace = THREE.SRGBColorSpace
  const environmentTarget = pmrem.fromEquirectangular(studioTexture)
  scene.environment = environmentTarget.texture
  scene.environmentIntensity = 1.05
  studioTexture.dispose()
  pmrem.dispose()

  const backdropTexture = createBackdropTexture()
  backdropTexture.colorSpace = THREE.SRGBColorSpace
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13),
    new THREE.MeshBasicMaterial({ map: backdropTexture, toneMapped: false })
  )
  backdrop.position.set(0, 1.15, -4.1)
  scene.add(backdrop)

  const rimLight = new THREE.DirectionalLight(0xa9e9ff, 4.6)
  rimLight.position.set(-4.2, 2.6, -4.2)
  scene.add(rimLight)

  const keyLight = new THREE.DirectionalLight(0xfff2df, 3.2)
  keyLight.position.set(4.4, 6.2, 4.6)
  scene.add(keyLight)

  const backGlow = new THREE.PointLight(0x66dcff, 7, 8, 2)
  backGlow.position.set(0.35, 0.65, -2.1)
  scene.add(backGlow)

  const fillLight = new THREE.PointLight(0xcfe8ff, 2, 6, 2)
  fillLight.position.set(-1.6, 2.2, 3.4)
  scene.add(fillLight)

  const lowFill = new THREE.PointLight(0x6fe8db, 1.2, 3.5, 2)
  lowFill.position.set(-0.8, -0.55, 2.4)
  scene.add(lowFill)

  const orb = createOrbObjects(scene)

  let targetPercent = Math.max(0, Math.min(100, initialPercent))
  let currentPercent = targetPercent
  let reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let hoverTarget = 0
  let hoverAmount = 0
  let pointerTarget = 0
  let pointerX = 0
  let pulseAmount = 0
  let last = performance.now()
  let running = false
  let disposed = false

  orb.setLevel(currentPercent)
  orb.updateRimBubbles(0, !reducedMotion)

  function setPercent(percent: number): void {
    targetPercent = Math.max(0, Math.min(100, percent))
    if (reducedMotion) {
      currentPercent = targetPercent
      orb.setLevel(currentPercent)
    }
  }

  function setReducedMotion(reduced: boolean): void {
    reducedMotion = reduced
    if (reduced) {
      currentPercent = targetPercent
      orb.setLevel(currentPercent)
      hoverAmount = 0
      pointerX = 0
      pulseAmount = 0
    }
  }

  function setHover(hovered: boolean): void {
    hoverTarget = hovered ? 1 : 0
  }

  function setPointer(x: number): void {
    pointerTarget = Math.max(-1, Math.min(1, x))
  }

  function pulse(strength = 1): void {
    pulseAmount = Math.max(pulseAmount, Math.max(0.3, Math.min(1.5, strength)))
    if (!reducedMotion) orb.spawnRipples()
  }

  function resize(width: number, height: number): void {
    if (disposed || width <= 0 || height <= 0) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    if (!running) renderer.render(scene, camera)
  }

  function tick(now: number): void {
    if (disposed) return
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    const time = now / 1000

    if (reducedMotion) {
      currentPercent = targetPercent
    } else {
      const delta = targetPercent - currentPercent
      currentPercent += Math.abs(delta) < 0.002 ? delta : delta * Math.min(1, dt * 5.5)
    }
    orb.setLevel(currentPercent)

    hoverAmount += (hoverTarget - hoverAmount) * Math.min(1, dt * 8)
    pointerX += (pointerTarget - pointerX) * Math.min(1, dt * 5)
    pulseAmount = Math.max(0, pulseAmount - dt * 1.9)

    const ambient = reducedMotion ? 0 : Math.sin(time * 0.16) * 0.055
    const pointer = reducedMotion ? 0 : pointerX * (0.025 + hoverAmount * 0.06)
    orb.glassMaterial.envMapIntensity = 1.2 + hoverAmount * 0.12 + pulseAmount * 0.18
    orb.liquidMaterial.emissiveIntensity = 0.14 + hoverAmount * 0.06 + pulseAmount * 0.12
    orb.surfaceMaterial.emissiveIntensity = 0.2 + hoverAmount * 0.04 + pulseAmount * 0.08
    orb.meniscusMaterial.emissiveIntensity = 0.7 + pulseAmount * 0.4
    orb.glowMaterial.opacity = reducedMotion ? 0 : hoverAmount * 0.32 + pulseAmount * 0.24
    orb.group.rotation.y = ambient + pointer

    if (!reducedMotion) {
      const targetFov = 30 - hoverAmount * 0.9 - pulseAmount * 1.1
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10)
      camera.updateProjectionMatrix()
      orb.updateRimBubbles(time, true)
      orb.updateRipples(dt)
    } else {
      orb.updateRimBubbles(time, false)
    }

    renderer.render(scene, camera)
  }

  function start(): void {
    if (running || disposed) return
    running = true
    last = performance.now()
    renderer.setAnimationLoop(tick)
  }

  function stop(): void {
    running = false
    renderer.setAnimationLoop(null)
  }

  function onVisibility(): void {
    if (document.hidden) stop()
    else start()
  }

  function onContextLost(event: Event): void {
    event.preventDefault()
    stop()
    onUnavailable()
  }

  document.addEventListener('visibilitychange', onVisibility)
  canvas.addEventListener('webglcontextlost', onContextLost)
  start()

  function destroy(): void {
    if (disposed) return
    disposed = true
    stop()
    document.removeEventListener('visibilitychange', onVisibility)
    canvas.removeEventListener('webglcontextlost', onContextLost)
    orb.dispose()
    backdropTexture.dispose()
    backdrop.geometry.dispose()
    ;(backdrop.material as THREE.Material).dispose()
    environmentTarget.dispose()
    renderer.dispose()
  }

  return {
    setPercent,
    setReducedMotion,
    setHover,
    setPointer,
    pulse,
    resize,
    destroy
  }
}
