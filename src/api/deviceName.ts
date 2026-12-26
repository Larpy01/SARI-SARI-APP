/** A readable name for this device, shown to the owner in the device list. */
export function guessDeviceName(userAgent: string, maxTouchPoints: number): string {
  if (/iPad/.test(userAgent)) return 'iPad'
  if (/iPhone/.test(userAgent)) return 'iPhone'
  // Since iPadOS 13, Safari on an iPad says it is a Mac. A Mac with a touch screen is an iPad.
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return 'iPad'
  return 'Browser'
}
