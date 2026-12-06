import { useResolveClassNames } from 'uniwind'

/**
 * Resolves a Tailwind text-color class into a concrete color for libraries
 * whose icons take a `color` prop (lucide) instead of a style object.
 */
export const useIconColor = (className: string): string | undefined => {
  const style = useResolveClassNames(className)
  return typeof style.color === 'string' ? style.color : undefined
}
