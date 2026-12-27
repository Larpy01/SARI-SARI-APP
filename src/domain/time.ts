const manilaDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The store's calendar day (YYYY-MM-DD) for a UTC ISO time, in Asia/Manila. */
export function businessDay(iso: string): string {
  return manilaDay.format(new Date(iso))
}

/** The store's calendar day right now. */
export function today(): string {
  return businessDay(new Date().toISOString())
}
