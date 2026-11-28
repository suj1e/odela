import { useEffect } from 'react'
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes'
import type { ComponentProps, ReactNode } from 'react'

function ThemeSync({ children }: { children: ReactNode }): React.JSX.Element {
  const { theme, resolvedTheme } = useTheme()

  useEffect(() => {
    if (!theme) return
    void window.odela?.app.setTheme(theme as 'light' | 'dark' | 'system').catch(() => {
      // The preview server has no native window to theme.
    })
  }, [theme, resolvedTheme])

  return <>{children}</>
}

export function ThemeProvider({
  children,
  ...props
}: ComponentProps<typeof NextThemesProvider>): React.JSX.Element {
  return (
    <NextThemesProvider {...props}>
      <ThemeSync>{children}</ThemeSync>
    </NextThemesProvider>
  )
}
