import en from '../i18n/en.json'
import sr from '../i18n/sr.json'
import type { Locale } from './save'
export type Dictionary = Record<string, string>
const DICTIONARIES: Record<Locale, Dictionary> = { sr, en }
/** The game is made for Serbian players: Serbian unless the browser explicitly prefers English. */
export function detectLocale(languages: readonly string[] | undefined): Locale {
  const first = (languages ?? []).find(Boolean) ?? ''
  return first.toLowerCase().startsWith('en') ? 'en' : 'sr'
}
/** A saved player choice always wins over browser detection. */
export function resolveLocale(saved: Locale | '', languages: readonly string[] | undefined): Locale {
  return saved === 'sr' || saved === 'en' ? saved : detectLocale(languages)
}
export class I18n {
  locale: Locale
  private listeners = new Set<(locale: Locale) => void>()
  constructor(locale: Locale) {
    this.locale = locale
    document.documentElement.lang = locale
  }
  /** Look up `key`, replacing `{name}` placeholders. Missing keys render the key so gaps are visible. */
  t(key: string, vars: Record<string, string | number> = {}): string {
    const text = DICTIONARIES[this.locale][key] ?? DICTIONARIES.sr[key] ?? key
    return text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`))
  }
  set(locale: Locale): void {
    if (locale === this.locale) return
    this.locale = locale
    document.documentElement.lang = locale
    for (const fn of this.listeners) fn(locale)
  }
  onChange(fn: (locale: Locale) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
}
export const DICTIONARY_KEYS = { sr: Object.keys(sr), en: Object.keys(en) }
