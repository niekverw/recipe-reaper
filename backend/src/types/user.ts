export interface User {
  id: string
  /** Optional: null for accounts created with just a username */
  email: string | null
  displayName: string
  /** Public @handle, unique case-insensitively, stored lowercase */
  username: string
  householdId?: string
  googleId?: string
  /** False for Google-only accounts that never set a password */
  hasPassword?: boolean
  defaultTranslationLanguage?: string
  createdAt: string
  updatedAt: string
}

export interface CreateUserRequest {
  username: string
  password: string
  email?: string | null
  displayName?: string
}

export interface LoginRequest {
  /** Username or email */
  identifier?: string
  /** Legacy field (cached clients): treated as the identifier */
  email?: string
  password: string
}

export interface UserRow {
  id: string
  email: string | null
  password_hash: string
  display_name: string
  username: string
  household_id: string | null
  google_id: string | null
  default_translation_language: string | null
  created_at: string
  updated_at: string
}