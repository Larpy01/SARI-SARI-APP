import type { Role } from '../domain/permissions'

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
