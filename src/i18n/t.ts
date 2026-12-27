import { useSyncExternalStore } from 'react'
import { ceb } from './ceb'
import { en } from './en'
import { fil } from './fil'

export type LabelKey = keyof typeof en
export type Language = 'en' | 'fil' | 'ceb'

/** Each language is listed under its own name. */
export const LANGUAGES: { id: Language; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'fil', name: 'Filipino' },
  { id: 'ceb', name: 'Bisaya' },
]

const tables: Record<Language, Record<LabelKey, string>> = { en, fil, ceb }
const STORAGE_KEY = 'sarisari.language'
const listeners = new Set<() => void>()

function saved(): Language {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (value === 'fil' || value === 'ceb') return value
  } catch {
    // Storage can be blocked. English still works.
  }
  return 'en'
}

let current: Language = saved()
if (typeof document !== 'undefined') document.documentElement.lang = current

export function setLanguage(next: Language): void {
  current = next
  document.documentElement.lang = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // The choice then lasts until the app is closed.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Re-renders the caller when the language changes. */
export const useLanguage = (): Language => useSyncExternalStore(subscribe, () => current)

/** Looks up a label. `params` fills {placeholders}. */
export function t(key: LabelKey, params?: Record<string, string | number>): string {
  let text: string = tables[current][key]
  if (params) {
    for (const [name, value] of Object.entries(params))
      text = text.replaceAll(`{${name}}`, String(value))
  }
  return text
}
