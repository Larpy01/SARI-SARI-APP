import type { Role } from './domain/permissions'

const localOwner: { id: string; role: Role } = { id: 'local-owner', role: 'owner' }

/**
 * Plan 1 has no sign-in, so every device acts as the Owner.
 * Plan 2 replaces this with the real signed-in user and role.
 */
export function useSession(): { id: string; role: Role } {
  return localOwner
}
