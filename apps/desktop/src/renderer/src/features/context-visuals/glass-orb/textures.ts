import * as THREE from 'three'

function canvas2d(width: number, height: number): {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
} {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  return { canvas, ctx }
}

export function createStudioEnvironmentTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(1024, 512)
  const base = ctx.createLinearGradient(0, 0, 0, 512)
  base.addColorStop(0, '#101a20')
  base.addColorStop(0.42, '#080d11')
  base.addColorStop(1, '#030506')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, 1024, 512)

  ctx.save()
  ctx.filter = 'blur(24px)'
  ctx.fillStyle = 'rgba(215, 243, 255, 0.5)'
  ctx.fillRect(142, 96, 118, 286)
  ctx.fillStyle = 'rgba(255, 220, 186, 0.24)'
  ctx.fillRect(742, 78, 72, 250)
  ctx.fillStyle = 'rgba(112, 240, 224, 0.18)'
  ctx.fillRect(844, 148, 26, 238)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
  ctx.fillRect(300, 22, 430, 46)
  ctx.restore()

  const floor = ctx.createLinearGradient(0, 380, 0, 512)
  floor.addColorStop(0, 'rgba(10, 18, 20, 0)')
  floor.addColorStop(1, 'rgba(2, 4, 5, 0.9)')
  ctx.fillStyle = floor
  ctx.fillRect(0, 360, 1024, 152)

  return new THREE.CanvasTexture(canvas)
}

export function createLiquidTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(64, 512)
  const gradient = ctx.createLinearGradient(0, 0, 0, 512)
  gradient.addColorStop(0, '#8afff0')
  gradient.addColorStop(0.08, '#32d4be')
  gradient.addColorStop(0.3, '#0a8b80')
  gradient.addColorStop(0.62, '#06665f')
  gradient.addColorStop(0.88, '#044d49')
  gradient.addColorStop(1, '#033330')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 512)
  for (let y = 0; y < 512; y += 3) {
    ctx.fillStyle = `rgba(180, 255, 244, ${0.008 + Math.random() * 0.018})`
    ctx.fillRect(0, y, 64, 1)
  }
  return new THREE.CanvasTexture(canvas)
}

export function createSurfaceTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(256, 256)
  const gradient = ctx.createRadialGradient(128, 128, 6, 128, 128, 128)
  gradient.addColorStop(0, 'rgba(9, 58, 54, 0.96)')
  gradient.addColorStop(0.3, 'rgba(12, 96, 88, 0.9)')
  gradient.addColorStop(0.72, 'rgba(40, 180, 160, 0.7)')
  gradient.addColorStop(1, 'rgba(155, 255, 239, 0.6)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(canvas)
}

export function createSurfaceNormalTexture(): THREE.CanvasTexture {
  const size = 256
  const { canvas, ctx } = canvas2d(size, size)
  const image = ctx.createImageData(size, size)
  const data = image.data
  const height = (x: number, y: number): number => {
    const dx = x - 128
    const dy = y - 128
    const r = Math.hypot(dx, dy)
    const angle = Math.atan2(dy, dx)
    return Math.sin(r * 0.17 + Math.sin(angle * 5) * 2.2) * 0.5 + Math.sin((x + y) * 0.08) * 0.25
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (height(x + 1, y) - height(x - 1, y)) * 0.5
      const dy = (height(x, y + 1) - height(x, y - 1)) * 0.5
      const nx = -dx * 2.2
      const ny = -dy * 2.2
      const nz = 1
      const length = Math.hypot(nx, ny, nz)
      const offset = (y * size + x) * 4
      data[offset] = Math.round((nx / length * 0.5 + 0.5) * 255)
      data[offset + 1] = Math.round((ny / length * 0.5 + 0.5) * 255)
      data[offset + 2] = Math.round((nz / length * 0.5 + 0.5) * 255)
      data[offset + 3] = 255
    }
  }

  ctx.putImageData(image, 0, 0)
  return new THREE.CanvasTexture(canvas)
}

export function createBackdropTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(1024, 1024)
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height)
  bg.addColorStop(0, '#101a22')
  bg.addColorStop(0.34, '#0a1118')
  bg.addColorStop(0.74, '#06090d')
  bg.addColorStop(1, '#040607')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const glow = ctx.createRadialGradient(520, 390, 20, 520, 390, 390)
  glow.addColorStop(0, 'rgba(87, 137, 143, 0.22)')
  glow.addColorStop(0.45, 'rgba(47, 83, 94, 0.1)')
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const vignette = ctx.createRadialGradient(512, 500, 250, 512, 500, 760)
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.5)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return new THREE.CanvasTexture(canvas)
}

export function createGlowTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(256, 256)
  const gradient = ctx.createRadialGradient(128, 128, 4, 128, 128, 128)
  gradient.addColorStop(0, 'rgba(180, 255, 244, 0.75)')
  gradient.addColorStop(0.22, 'rgba(89, 245, 220, 0.35)')
  gradient.addColorStop(0.62, 'rgba(25, 130, 120, 0.12)')
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(canvas)
}
