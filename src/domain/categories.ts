/** Fixed list of product categories. Stored as these keys; the words shown come from en.ts. */
export const CATEGORY_KEYS = [
  'softdrinks',
  'juice-water',
  'beer-liquor',
  'canned',
  'snacks',
  'candies',
  'cigarettes',
  'noodles',
  'biscuits-bread',
  'coffee-milk',
  'cooking',
  'rice-grains',
  'toiletries',
  'household',
  'other',
] as const

export type CategoryKey = (typeof CATEGORY_KEYS)[number]

export const isCategoryKey = (value: string): value is CategoryKey =>
  (CATEGORY_KEYS as readonly string[]).includes(value)
