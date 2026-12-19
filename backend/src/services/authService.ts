import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { userModel } from '../models/userModel'
import { passwordResetModel } from '../models/passwordResetModel'
import { emailService } from './emailService'
import { CreateUserRequest, UserRow } from '../types/user'
import { getFrontendUrl } from '../utils/frontendUrl'
import { logger } from '../utils/logger'
import { MAX_DISPLAY_NAME_LENGTH, normalizeDisplayName } from '../utils/displayName'

export const MIN_PASSWORD_LENGTH = 6
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000 // 1 hour

/** Error whose message is safe to show to the user */
export class AuthError extends Error {
  constructor(message: string, public status: number = 400) {
    super(message)
    this.name = 'AuthError'
  }
}

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

/**
 * Service for authentication business logic
 */
export class AuthService {
  /**
   * Validate registration data
   * @param email - User email
   * @param password - User password
   * @param displayName - User display name
   * @returns Validation result
   */
  validateRegistration(
    email: string,
    password: string,
    displayName: string
  ): { valid: boolean; error?: string } {
    if (!email || !password || !displayName) {
      return {
        valid: false,
        error: 'Email, password, and display name are required'
      }
    }

    const passwordError = this.validatePassword(password)
    if (passwordError) {
      return { valid: false, error: passwordError }
    }

    return { valid: true }
  }

  /**
   * Register a new user
   * @param userData - User registration data
   * @returns Created user
   * @throws Error if user already exists or creation fails
   */
  async registerUser(userData: CreateUserRequest) {
    const { email, password, displayName } = userData

    // Check if user already exists
    const existingUser = await userModel.findByEmail(email)
    if (existingUser) {
      throw new Error(
        'An account with this email already exists. Sign in instead: use "Continue with Google" ' +
        'or "Forgot password?" if you don\'t know the password.'
      )
    }

    // Create user
    return await userModel.create({ email, password, displayName })
  }

  /**
   * Google sign-in: find the account by email (linking Google on first use) or create one.
   * Google's name is only used when the account is created; later sign-ins never touch
   * display_name, so a name the user changed in Settings stays.
   */
  async googleSignIn(profile: { email: string; googleId: string; displayName: string }): Promise<UserRow> {
    const existing = await userModel.findByEmail(profile.email)
    if (existing) {
      return existing.google_id ? existing : this.linkGoogleToExistingUser(existing, profile.googleId)
    }
    const name = normalizeDisplayName(profile.displayName)
    const created = await userModel.createGoogleUser({
      email: profile.email,
      displayName: [...name].slice(0, MAX_DISPLAY_NAME_LENGTH).join('').trim() || 'Google User',
      googleId: profile.googleId
    })
    const row = await userModel.findById(created.id)
    if (!row) throw new Error('Google user was not saved')
    return row
  }

  /**
   * First Google sign-in for an existing email/password account: link it.
   * Sign-up never verified the email, so whoever set that password may not own the
   * address. Google has just proved ownership, so drop the old password and end all
   * existing sessions. The owner can set a new password in Settings.
   * Accounts that are already linked never come through here and are unaffected.
   */
  async linkGoogleToExistingUser(user: UserRow, googleId: string): Promise<UserRow> {
    await userModel.linkGoogleAccount(user.id, googleId)
    if (user.password_hash) {
      await userModel.clearPassword(user.id)
      await userModel.deleteSessions(user.id)
      logger.info(`Linked Google to existing account ${user.id}; cleared its unverified password`)
    }
    return { ...user, google_id: googleId, password_hash: '' }
  }

  /** Returns an error message, or null if the password is acceptable */
  validatePassword(password: unknown): string | null {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`
    }
    if (password.length > 200) {
      return 'Password is too long'
    }
    return null
  }

  /**
   * Email a one-time reset link if an account exists for this address.
   * Resolves the same way whether or not the account exists, so callers
   * cannot use it to find out which emails are registered.
   */
  async requestPasswordReset(email: string): Promise<void> {
    const user = await userModel.findByEmail(email.toLowerCase().trim())
    if (!user) return

    const token = crypto.randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS)
    await passwordResetModel.create(user.id, hashResetToken(token), expiresAt)

    const resetUrl = `${getFrontendUrl()}/reset-password?token=${encodeURIComponent(token)}`
    // Not awaited: the response time must not depend on whether the account exists,
    // and delivery failures are not reported to the requester.
    emailService.sendPasswordResetEmail(user.email, resetUrl).catch((error) => {
      logger.error('Failed to send password reset email:', error)
    })
  }

  /** Set a new password using a reset token, and log the user out everywhere */
  async resetPassword(token: unknown, newPassword: unknown): Promise<void> {
    const passwordError = this.validatePassword(newPassword)
    if (passwordError) throw new AuthError(passwordError)
    if (typeof token !== 'string' || token.length === 0) {
      throw new AuthError('This reset link is invalid or has expired.')
    }

    const row = await passwordResetModel.consume(hashResetToken(token))
    if (!row) throw new AuthError('This reset link is invalid or has expired.')

    await userModel.updatePassword(row.user_id, newPassword as string)
    await userModel.deleteSessions(row.user_id)
  }

  /**
   * Change (or, for Google-only accounts, set) the password of a signed-in user.
   * Other sessions are logged out; the current one is kept.
   */
  async changePassword(
    userId: string,
    currentPassword: unknown,
    newPassword: unknown,
    currentSessionId?: string
  ): Promise<void> {
    const passwordError = this.validatePassword(newPassword)
    if (passwordError) throw new AuthError(passwordError)

    const user = await userModel.findById(userId)
    if (!user) throw new AuthError('Not authenticated', 401)

    if (user.password_hash) {
      const ok = typeof currentPassword === 'string' &&
        await bcrypt.compare(currentPassword, user.password_hash)
      if (!ok) throw new AuthError('Current password is incorrect')
    }

    await userModel.updatePassword(userId, newPassword as string)
    await userModel.deleteSessions(userId, currentSessionId)
  }
}

// Export singleton instance
export const authService = new AuthService()
