import type { WireEvent } from '../domain/eventRules'
import type { Role } from '../domain/permissions'

export type { WireEvent } from '../domain/eventRules'

// The shapes the server sends. They match server/src/auth.ts, users.ts and devices.ts.

export interface AuthUser {
  id: string
  username: string
  displayName: string
  role: Role
}

export interface Session {
  token: string
  expiresAt: string
  user: AuthUser
}

export interface UserSummary {
  id: string
  username: string
  displayName: string
  role: Role
  active: boolean
  createdAt: string
  lastLoginAt: string | null
}

export interface DeviceSummary {
  id: string
  name: string
  revoked: boolean
  firstSeen: string
  lastSeen: string | null
  lastUser: string | null
}

export interface DeviceDetails {
  deviceId: string
  deviceName: string
}

// Sync: these match server/src/sync.ts.

export interface PushResult {
  id: string
  status: 'accepted' | 'duplicate' | 'rejected'
  serverSeq?: number
  reason?:
    | 'invalid'
    | 'forbidden'
    | 'forbidden_price'
    | 'user_mismatch'
    | 'device_mismatch'
    | 'clock_ahead'
}

export interface PushResponse {
  results: PushResult[]
  clockSkewMs: number | null
}

export interface PulledEvent extends WireEvent {
  serverSeq: number
}

export interface PullResponse {
  events: PulledEvent[]
  hasMore: boolean
}
