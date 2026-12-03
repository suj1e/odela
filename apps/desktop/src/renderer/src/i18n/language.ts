export const LANGUAGES = [
  { value: 'zh-CN', label: '中文' },
  { value: 'en', label: 'English' }
] as const

export type DesktopLanguage = (typeof LANGUAGES)[number]['value']

const supported = new Set<string>(LANGUAGES.map((language) => language.value))

export function isDesktopLanguage(value: unknown): value is DesktopLanguage {
  return typeof value === 'string' && supported.has(value)
}
