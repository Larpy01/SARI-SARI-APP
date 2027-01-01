export const INTERVAL_MS = 10 * 60_000

/** Time left until :00, :10, :20 and so on, so all devices wake the database together. */
export const msToNextMark = (now: number): number => INTERVAL_MS - (now % INTERVAL_MS)
