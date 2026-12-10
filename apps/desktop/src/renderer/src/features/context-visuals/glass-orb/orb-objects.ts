import * as THREE from 'three'
import { LIQUID_RADIUS, ORB_CENTER_Y, ORB_RADIUS, orbLevel } from './orb-level'
import {
  createGlowTexture,
  createLiquidTexture,
  createSurfaceNormalTexture,
  createSurfaceTexture
} from './textures'

export interface OrbObjects {
  group: THREE.Group
  glassMaterial: THREE.MeshPhysicalMaterial
  liquidMaterial: THREE.MeshPhysicalMaterial
  surfaceMaterial: THREE.MeshStandardMaterial
  meniscusMaterial: THREE.MeshPhysicalMaterial
  glowMaterial: THREE.SpriteMaterial
  setLevel: (percent: number) => void
  updateRimBubbles: (time: number, motion: boolean) => void
  spawnRipples: () => void
  updateRipples: (dt: number) => void
  dispose: () => void
}

export function createOrbObjects(scene: THREE.Scene): OrbObjects {
  const group = new THREE.Group()
  group.position.y = ORB_CENTER_Y
  scene.add(group)

  const glassGeometry = new THREE.SphereGeometry(ORB_RADIUS, 128, 96)
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.009,
    metalness: 0,
    transmission: 1,
    thickness: 0.26,
    ior: 1.5,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.2,
    attenuationColor: new THREE.Color(0xd3fff6),
    attenuationDistance: 3.2,
    specularIntensity: 1,
    side: THREE.DoubleSide
  })
  const glass = new THREE.Mesh(glassGeometry, glassMaterial)
  glass.renderOrder = 3
  group.add(glass)

  const liquidClip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)
  const liquidTexture = createLiquidTexture()
  liquidTexture.colorSpace = THREE.SRGBColorSpace
  const liquidMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: liquidTexture,
    roughness: 0.06,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMapIntensity: 0.75,
    emissive: new THREE.Color(0x14b9a3),
    emissiveMap: liquidTexture,
    emissiveIntensity: 0.14,
    ior: 1.34,
    specularIntensity: 1,
    clippingPlanes: [liquidClip]
  })
  const liquid = new THREE.Mesh(new THREE.SphereGeometry(LIQUID_RADIUS, 96, 72), liquidMaterial)
  liquid.renderOrder = 1
  group.add(liquid)

  const surfaceTexture = createSurfaceTexture()
  surfaceTexture.colorSpace = THREE.SRGBColorSpace
  const surfaceNormal = createSurfaceNormalTexture()
  surfaceNormal.wrapS = THREE.RepeatWrapping
  surfaceNormal.wrapT = THREE.RepeatWrapping
  const surfaceGeometry = new THREE.CircleGeometry(1, 96)
  surfaceGeometry.rotateX(-Math.PI / 2)
  const surfaceMaterial = new THREE.MeshStandardMaterial({
    color: 0x2a8e82,
    map: surfaceTexture,
    normalMap: surfaceNormal,
    normalScale: new THREE.Vector2(0.12, 0.12),
    roughness: 0.72,
    metalness: 0,
    envMapIntensity: 0,
    emissive: new THREE.Color(0x0a4f48),
    emissiveMap: surfaceTexture,
    emissiveIntensity: 0.2,
    side: THREE.FrontSide
  })
  const surface = new THREE.Mesh(surfaceGeometry, surfaceMaterial)
  surface.renderOrder = 2
  group.add(surface)

  const meniscusGeometry = new THREE.TorusGeometry(1, 0.009, 8, 96)
  meniscusGeometry.rotateX(Math.PI / 2)
  const meniscusMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xb9fff2,
    roughness: 0.03,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    emissive: new THREE.Color(0x66ffe8),
    emissiveIntensity: 0.7
  })
  const meniscus = new THREE.Mesh(meniscusGeometry, meniscusMaterial)
  meniscus.renderOrder = 2
  group.add(meniscus)

  const rimBubbleCount = 24
  const rimBubbleMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xd9fff8,
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    emissive: new THREE.Color(0x2a8f80),
    emissiveIntensity: 0.62
  })
  const rimBubbleGeometry = new THREE.SphereGeometry(1, 7, 6)
  const rimBubbleMesh = new THREE.InstancedMesh(
    rimBubbleGeometry,
    rimBubbleMaterial,
    rimBubbleCount
  )
  rimBubbleMesh.frustumCulled = false
  rimBubbleMesh.renderOrder = 2
  group.add(rimBubbleMesh)

  const rimBubbles = Array.from({ length: rimBubbleCount }, () => ({
    angle: Math.random() * Math.PI * 2,
    radiusFactor: 0.16 + Math.random() * 0.8,
    size: 0.005 + Math.random() * 0.011,
    phase: Math.random() * Math.PI * 2,
    bob: 0.0015 + Math.random() * 0.0035
  }))
  const rimDummy = new THREE.Object3D()

  const rippleGeometry = new THREE.RingGeometry(0.94, 1, 64)
  rippleGeometry.rotateX(-Math.PI / 2)
  const rippleRings = Array.from({ length: 3 }, (_, index) => {
    const material = new THREE.MeshBasicMaterial({
      color: 0xa8fff2,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      depthTest: false,
      toneMapped: false
    })
    const mesh = new THREE.Mesh(rippleGeometry, material)
    mesh.visible = false
    mesh.renderOrder = 6
    group.add(mesh)
    return { mesh, material, active: false, age: 0, delay: index * 0.13 }
  })

  const glowTexture = createGlowTexture()
  const glowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0x62f2db,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false
  })
  const glow = new THREE.Sprite(glowMaterial)
  glow.position.set(0, ORB_CENTER_Y + 0.04, -0.8)
  glow.scale.set(4.15, 4.15, 1)
  scene.add(glow)

  let currentLevel = orbLevel(0)

  function setLevel(percent: number): void {
    const next = orbLevel(percent)
    currentLevel = next
    liquid.visible = next.liquidVisible
    surface.visible = next.surfaceVisible
    meniscus.visible = next.surfaceVisible
    liquidClip.constant = ORB_CENTER_Y + next.level
    surface.position.y = next.level + 0.0015
    surface.scale.set(Math.max(0.001, next.radius), 1, Math.max(0.001, next.radius))
    meniscus.position.y = next.level
    meniscus.scale.set(Math.max(0.001, next.radius), 1, Math.max(0.001, next.radius))
  }

  function updateRimBubbles(time: number, motion: boolean): void {
    const { level, radius, surfaceVisible } = currentLevel
    for (let i = 0; i < rimBubbles.length; i += 1) {
      const bubble = rimBubbles[i]
      if (!surfaceVisible) {
        rimDummy.position.set(0, -10, 0)
        rimDummy.scale.setScalar(0)
        rimDummy.updateMatrix()
        rimBubbleMesh.setMatrixAt(i, rimDummy.matrix)
        continue
      }
      const r = radius * bubble.radiusFactor
      rimDummy.position.set(
        Math.cos(bubble.angle) * r,
        level + 0.01 + (motion ? Math.sin(time * 1.7 + bubble.phase) * bubble.bob : 0),
        Math.sin(bubble.angle) * r
      )
      rimDummy.scale.setScalar(bubble.size)
      rimDummy.updateMatrix()
      rimBubbleMesh.setMatrixAt(i, rimDummy.matrix)
    }
    rimBubbleMesh.instanceMatrix.needsUpdate = true
  }

  function spawnRipples(): void {
    for (const ring of rippleRings) {
      ring.active = true
      ring.age = -ring.delay
    }
  }

  function updateRipples(dt: number): void {
    const { level, radius, surfaceVisible } = currentLevel
    for (const ring of rippleRings) {
      if (!ring.active) continue
      ring.age += dt
      if (ring.age < 0) {
        ring.mesh.visible = false
        continue
      }
      const progress = Math.min(1, ring.age / 0.85)
      const scale = Math.max(0.001, radius * (0.16 + progress * 0.92))
      ring.mesh.visible = progress < 1 && surfaceVisible
      ring.mesh.position.y = level + 0.004
      ring.mesh.scale.set(scale, 1, scale)
      ring.material.opacity = Math.sin(progress * Math.PI) * 0.55
      if (progress >= 1) {
        ring.active = false
        ring.mesh.visible = false
      }
    }
  }

  function dispose(): void {
    glassGeometry.dispose()
    liquid.geometry.dispose()
    surfaceGeometry.dispose()
    meniscusGeometry.dispose()
    rimBubbleGeometry.dispose()
    rimBubbleMaterial.dispose()
    rippleGeometry.dispose()
    for (const ring of rippleRings) ring.material.dispose()
    glowTexture.dispose()
    glowMaterial.dispose()
    liquidTexture.dispose()
    surfaceTexture.dispose()
    surfaceNormal.dispose()
    glassMaterial.dispose()
    liquidMaterial.dispose()
    surfaceMaterial.dispose()
    meniscusMaterial.dispose()
  }

  return {
    group,
    glassMaterial,
    liquidMaterial,
    surfaceMaterial,
    meniscusMaterial,
    glowMaterial,
    setLevel,
    updateRimBubbles,
    spawnRipples,
    updateRipples,
    dispose
  }
}
