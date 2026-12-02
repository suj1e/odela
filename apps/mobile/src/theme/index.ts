import { StyleSheet } from 'react-native-unistyles'

/**
 * Surface roles mirror the desktop design system: `canvas` is the page,
 * `surface` is the single raised surface, `overlay` dims everything behind a
 * modal. Components consume roles, never raw colors.
 */
const shared = {
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  radii: {
    sm: 8,
    md: 12,
    lg: 16,
    pill: 999,
  },
  typography: {
    title: 26,
    heading: 18,
    body: 15,
    label: 13,
    caption: 11,
  },
} as const

export const lightTheme = {
  ...shared,
  colors: {
    canvas: '#fbfaf6',
    surface: '#fffdf8',
    overlay: 'rgba(37, 35, 30, 0.22)',
    stateHover: 'rgba(37, 35, 30, 0.04)',
    stateActive: 'rgba(37, 35, 30, 0.08)',
    borderSubtle: 'rgba(37, 35, 30, 0.10)',
    borderStrong: 'rgba(37, 35, 30, 0.18)',
    text: '#25231e',
    textMuted: '#6f6b62',
    textFaint: '#8a867c',
    brand: '#0f766e',
    brandSoft: 'rgba(15, 118, 110, 0.12)',
    onBrand: '#ffffff',
    danger: '#c2413b',
    dangerSoft: 'rgba(194, 65, 59, 0.12)',
    success: '#2f7d67',
    blocked: '#b45309',
    info: '#0891b2',
    userBubble: 'rgba(15, 118, 110, 0.10)',
    codeBg: 'rgba(37, 35, 30, 0.05)',
  },
}

export const darkTheme: typeof lightTheme = {
  ...shared,
  colors: {
    canvas: '#161618',
    surface: '#1d1d20',
    overlay: 'rgba(0, 0, 0, 0.62)',
    stateHover: 'rgba(242, 239, 232, 0.05)',
    stateActive: 'rgba(242, 239, 232, 0.09)',
    borderSubtle: 'rgba(255, 255, 255, 0.10)',
    borderStrong: 'rgba(255, 255, 255, 0.17)',
    text: '#f2efe8',
    textMuted: '#b3aea5',
    textFaint: '#a7a29a',
    brand: '#5eead4',
    brandSoft: 'rgba(94, 234, 212, 0.14)',
    onBrand: '#06201d',
    danger: '#ef9a9a',
    dangerSoft: 'rgba(239, 154, 154, 0.14)',
    success: '#6ee7b7',
    blocked: '#f0a68a',
    info: '#67e8f9',
    userBubble: 'rgba(94, 234, 212, 0.10)',
    codeBg: 'rgba(255, 255, 255, 0.07)',
  },
}

export type AppTheme = typeof lightTheme

declare module 'react-native-unistyles' {
  export interface UnistylesThemes {
    light: typeof lightTheme
    dark: typeof lightTheme
  }
}

StyleSheet.configure({
  themes: { light: lightTheme, dark: darkTheme },
  settings: { adaptiveThemes: true },
})

export const statusColor = (theme: AppTheme, status: string): string => {
  switch (status) {
    case 'working':
      return theme.colors.brand
    case 'done':
      return theme.colors.success
    case 'blocked':
      return theme.colors.blocked
    case 'error':
      return theme.colors.danger
    default:
      return theme.colors.textFaint
  }
}
