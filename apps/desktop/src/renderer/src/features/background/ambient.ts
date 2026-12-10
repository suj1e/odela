export interface AmbientBackground {
  id: string
  label: string
  css: string
}

const soft = (color: string, amount: number): string =>
  `color-mix(in oklab, ${color} ${amount}%, transparent)`

export const AMBIENT_BACKGROUNDS: AmbientBackground[] = [
  {
    id: 'aurora',
    label: 'Aurora',
    css: `radial-gradient(ellipse at 18% 8%, ${soft('var(--brand-2)', 34)} 0%, transparent 55%), radial-gradient(ellipse at 82% 26%, ${soft('var(--brand-1)', 28)} 0%, transparent 52%), linear-gradient(145deg, var(--canvas), color-mix(in oklab, var(--canvas) 72%, var(--brand-soft)))`
  },
  {
    id: 'dusk',
    label: 'Dusk',
    css: `radial-gradient(ellipse at 76% 12%, ${soft('#f59e7b', 30)} 0%, transparent 48%), radial-gradient(ellipse at 12% 84%, ${soft('#7c5cff', 22)} 0%, transparent 52%), linear-gradient(150deg, var(--canvas), color-mix(in oklab, var(--canvas) 78%, #3b2730))`
  },
  {
    id: 'mist',
    label: 'Mist',
    css: `radial-gradient(ellipse at 50% 0%, ${soft('#9db8c8', 26)} 0%, transparent 58%), linear-gradient(160deg, var(--canvas), color-mix(in oklab, var(--canvas) 68%, #7b929e))`
  },
  {
    id: 'paper',
    label: 'Paper',
    css: `radial-gradient(ellipse at 20% 20%, ${soft('#f7efe2', 42)} 0%, transparent 60%), linear-gradient(135deg, var(--canvas), color-mix(in oklab, var(--canvas) 84%, #d9cbb8))`
  },
  {
    id: 'ember',
    label: 'Ember',
    css: `radial-gradient(ellipse at 80% 18%, ${soft('#b64a3a', 30)} 0%, transparent 48%), radial-gradient(ellipse at 18% 90%, ${soft('#6d2b24', 26)} 0%, transparent 52%), linear-gradient(150deg, var(--canvas), color-mix(in oklab, var(--canvas) 74%, #2d1b18))`
  },
  {
    id: 'tide',
    label: 'Tide',
    css: `radial-gradient(ellipse at 72% 24%, ${soft('#2d8f9e', 30)} 0%, transparent 52%), radial-gradient(ellipse at 18% 82%, ${soft('#215b75', 24)} 0%, transparent 50%), linear-gradient(150deg, var(--canvas), color-mix(in oklab, var(--canvas) 74%, #143b47))`
  },
  {
    id: 'ink',
    label: 'Ink',
    css: `radial-gradient(ellipse at 30% 10%, ${soft('#77808f', 20)} 0%, transparent 55%), linear-gradient(160deg, color-mix(in oklab, var(--canvas) 82%, #0c0d10), var(--canvas))`
  },
  {
    id: 'linen',
    label: 'Linen',
    css: `repeating-linear-gradient(0deg, transparent 0 3px, ${soft('#8b7b68', 5)} 3px 4px), repeating-linear-gradient(90deg, transparent 0 3px, ${soft('#8b7b68', 4)} 3px 4px), linear-gradient(145deg, var(--canvas), color-mix(in oklab, var(--canvas) 84%, #c7b8a4))`
  }
]

export function ambientBackground(id: string | null): AmbientBackground | null {
  return AMBIENT_BACKGROUNDS.find((item) => item.id === id) ?? AMBIENT_BACKGROUNDS[0]
}
