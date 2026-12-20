export interface User {
  id: string
  /** Optional: null when the user never gave one */
  email: string | null
  /** May be empty */
  displayName: string
  /** Public @handle (lowercase) */
  username: string
  householdId?: string
  googleId?: string
  /** False for Google-only accounts that never set a password */
  hasPassword?: boolean
  defaultTranslationLanguage?: string
  createdAt: string
  updatedAt: string
}

export interface Household {
  id: string
  name: string
  inviteCode?: string
  createdBy: string
  createdAt: string
  members?: HouseholdMember[]
}

export interface HouseholdMember {
  id: string
  email: string | null
  displayName: string
  username: string
  joinedAt: string
}

export interface LoginData {
  /** Username or email */
  identifier: string
  password: string
}

export interface RegisterData {
  username: string
  password: string
  email?: string
  displayName?: string
}

export interface CreateHouseholdData {
  name: string
}

export interface JoinHouseholdData {
  inviteCode: string
}