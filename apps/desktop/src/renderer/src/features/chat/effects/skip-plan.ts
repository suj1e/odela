export interface SkipContact {
  at: number
  x: number
  y: number
  height: number
  strength: number
  final: boolean
}

export interface SkipPlan {
  contacts: SkipContact[]
}

const EDGE = 18
const MIN_TOP = 30
const MIN_BOTTOM = 30

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/**
 * Plan a stone skipping across the glyph water. The first contact is the click;
 * the remaining contacts are 3-5 decreasing hops in any direction.
 */
export function createSkipPlan(
  width: number,
  height: number,
  x: number,
  y: number,
  random: () => number = Math.random
): SkipPlan {
  const safeWidth = Math.max(1, width)
  const safeHeight = Math.max(1, height)
  const maxX = Math.max(EDGE, safeWidth - EDGE)
  const maxY = Math.max(MIN_TOP, safeHeight - MIN_BOTTOM)
  const startX = clamp(x, EDGE, maxX)
  const startY = clamp(y, MIN_TOP, maxY)

  const hops = 3 + Math.floor(random() * 3)
  const baseReach = Math.min(150, Math.max(60, safeWidth * 0.09))
  const contacts: SkipContact[] = [
    { at: 0, x: startX, y: startY, height: 0, strength: 1, final: false }
  ]

  let previousX = startX
  let previousY = startY
  let angle = random() * Math.PI * 2
  let at = 0

  for (let index = 0; index < hops; index += 1) {
    at += 0.19 + random() * 0.07
    angle += (random() - 0.5) * 0.5
    const reach = baseReach * (0.72 + random() * 0.55) * (1 - index * 0.07)

    let dx = Math.cos(angle) * reach
    let dy = Math.sin(angle) * reach
    if (previousX + dx < EDGE || previousX + dx > maxX) {
      angle = Math.PI - angle
      dx = -dx
    }
    if (previousY + dy < MIN_TOP || previousY + dy > maxY) {
      angle = -angle
      dy = -dy
    }

    const nextX = clamp(previousX + dx, EDGE, maxX)
    const nextY = clamp(previousY + dy, MIN_TOP, maxY)
    const final = index === hops - 1
    contacts.push({
      at,
      x: nextX,
      y: nextY,
      height: (12 + random() * 13) * (1 - index * 0.07),
      strength: final ? 1.25 : 0.68 - index * 0.05,
      final
    })
    previousX = nextX
    previousY = nextY
  }

  return { contacts }
}
