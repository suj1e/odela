import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import enCommon from './locales/en/common.json'
import enPanes from './locales/en/panes.json'
import enChat from './locales/en/chat.json'
import enSession from './locales/en/session.json'
import enSettings from './locales/en/settings.json'
import zhCommon from './locales/zh-CN/common.json'
import zhPanes from './locales/zh-CN/panes.json'
import zhChat from './locales/zh-CN/chat.json'
import zhSession from './locales/zh-CN/session.json'
import zhSettings from './locales/zh-CN/settings.json'

export const LANGUAGES = [
  { value: 'zh-CN', label: '中文' },
  { value: 'en', label: 'English' }
] as const

export type DesktopLanguage = (typeof LANGUAGES)[number]['value']

const resources = {
  'zh-CN': {
    translation: {
      ...zhCommon,
      ...zhChat,
      ...zhPanes,
      ...zhSession,
      ...zhSettings
    }
  },
  en: {
    translation: {
      ...enCommon,
      ...enChat,
      ...enPanes,
      ...enSession,
      ...enSettings
    }
  }
}

const supported = new Set<string>(LANGUAGES.map((language) => language.value))

export function isDesktopLanguage(value: unknown): value is DesktopLanguage {
  return typeof value === 'string' && supported.has(value)
}

export function setLanguage(language: DesktopLanguage): void {
  void i18n.changeLanguage(language)
  document.documentElement.lang = language
}

export function initI18n(language: DesktopLanguage): typeof i18n {
  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      resources,
      lng: language,
      fallbackLng: 'zh-CN',
      interpolation: { escapeValue: false },
      returnNull: false
    })
  } else {
    setLanguage(language)
  }
  document.documentElement.lang = language
  return i18n
}

export default i18n
