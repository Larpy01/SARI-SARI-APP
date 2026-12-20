/** UUIDv7: 48-bit millisecond time first, so ids sort by creation time. */
export function newId(): string {
  const time = Date.now().toString(16).padStart(12, '0')
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const variant = ['8', '9', 'a', 'b'][parseInt(rand[3], 16) & 3]
  return [
    time.slice(0, 8),
    time.slice(8, 12),
    `7${rand.slice(0, 3)}`,
    `${variant}${rand.slice(4, 7)}`,
    rand.slice(8, 20),
  ].join('-')
}
