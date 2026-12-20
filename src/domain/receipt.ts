/** DEVICECODE-yyyymmdd-0001. `businessDay` is YYYY-MM-DD. */
export function receiptNumber(deviceCode: string, businessDay: string, sequence: number): string {
  return `${deviceCode}-${businessDay.replaceAll('-', '')}-${String(sequence).padStart(4, '0')}`
}
