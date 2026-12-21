import { en } from './en'

export type LabelKey = keyof typeof en

/** Looks up a label. `params` fills {placeholders}. */
export function t(key: LabelKey, params?: Record<string, string | number>): string {
  let text: string = en[key]
  if (params) {
    for (const [name, value] of Object.entries(params))
      text = text.replaceAll(`{${name}}`, String(value))
  }
  return text
}
