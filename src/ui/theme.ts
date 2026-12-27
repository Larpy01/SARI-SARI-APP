import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const KEY = 'sarisari.theme'
const listeners = new Set<() => void>()

/** The saved choice, otherwise whatever the device uses. */
function initial(): Theme {
  try {
    const value = localStorage.getItem(KEY)
    if (value === 'light' || value === 'dark') return value
  } catch {
    // Storage can be blocked.
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

let current: Theme = initial()
document.documentElement.dataset.theme = current

export function setTheme(next: Theme): void {
  current = next
  document.documentElement.dataset.theme = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Kept until the app is closed.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, () => current)
