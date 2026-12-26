/** Holds the token the API client sends. A plain object, so changing it never re-renders anything. */
export function createTokenHolder() {
  let token: string | null = null
  return {
    get: (): string | null => token,
    set: (value: string | null): void => {
      token = value
    },
  }
}
