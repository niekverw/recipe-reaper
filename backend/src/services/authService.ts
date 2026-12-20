import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { userModel, UsernameTakenError, EmailTakenError } from '../models/userModel'
import { passwordResetModel } from '../models/passwordResetModel'
import { emailService } from './emailService'
import { CreateUserRequest, UserRow } from '../types/user'
import { getFrontendUrl } from '../utils/frontendUrl'
import { logger } from '../utils/logger'
import { MAX_DISPLAY_NAME_LENGTH, normalizeDisplayName, validateOptionalDisplayName } from '../utils/displayName'
import { normalizeEmail, validateEmail } from '../utils/email'
import { normalizeUsername, validateUsernameFormat } from '../utils/usernameGenerator'

export const MIN_PASSWORD_LENGTH = 6
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000 // 1 hour

/** Error whose message is safe to show to the user */
export class AuthError extends Error {
  constructor(message: string, public status: number = 400, public code?: string) {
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
   * Validate registration data. Username and password are required; email and
   * display name are optional (blank is fine).
   */
  validateRegistration(
    username: unknown,
    password: unknown,
    email?: unknown,
    displayName?: unknown
  ): { valid: boolean; error?: string } {
    if (typeof username !== 'string' || !username.trim() || !password) {
      return { valid: false, error: 'Username and password are required' }
    }
    const usernameError = validateUsernameFormat(normalizeUsername(username))
    if (usernameError) return { valid: false, error: usernameError }

    const passwordError = this.validatePassword(password)
    if (passwordError) return { valid: false, error: passwordError }

    if (email !== undefined && email !== null && email !== '') {
      const emailError = validateEmail(email)
      if (emailError) return { valid: false, error: emailError }
    }

    if (displayName !== undefined && displayName !== null && displayName !== '') {
      const nameError = validateOptionalDisplayName(displayName)
      if (nameError) return { valid: false, error: nameError }
    }

    return { valid: true }
  }

  /**
   * Register a new user
   * @param userData - User registration data
   * @returns Created user
   * @throws Error if the username/email is taken or creation fails
   */
  async registerUser(userData: CreateUserRequest) {
    const { password } = userData
    // The user model normalizes username and email; display name is normalized here
    const { username } = userData
    const email = userData.email || undefined
    const displayName = normalizeDisplayName(userData.displayName ?? '')

    if (await userModel.usernameTaken(username)) {
      throw new UsernameTakenError()
    }

    if (email) {
      const existingUser = await userModel.findByEmail(email)
      if (existingUser) {
        throw new EmailTakenError(
          'An account with this email already exists. Sign in instead: use "Continue with Google" ' +
          'or "Forgot password?" if you don\'t know the password.'
        )
      }
    }

    // Create user
    return await userModel.create({ username, email, password, displayName })
  }

  /**
   * Google sign-in: find the account by Google id, else by email (linking Google on first use),
   * else create one. The id lookup comes first so a later email change can't orphan the link.
   * Google's name is only used when the account is created; later sign-ins never touch
   * display_name, so a name the user changed in Settings stays.
   */
  async googleSignIn(profile: { email: string; googleId: string; displayName: string }): Promise<UserRow> {
    const linked = await userModel.findByGoogleId(profile.googleId)
    if (linked) return linked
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
    const user = await userModel.findByEmail(email)
    if (!user || !user.email) return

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

  /** Passwordless (Google-only) accounts have nothing to check; otherwise the password must match. */
  async verifyCurrentPassword(user: UserRow, currentPassword: unknown): Promise<void> {
    if (!user.password_hash) return
    const ok = typeof currentPassword === 'string' && await bcrypt.compare(currentPassword, user.password_hash)
    if (!ok) throw new AuthError('Current password is incorrect')
  }

  /**
   * Set, change or remove (null / blank) a signed-in user's email. Requires the current password,
   * so a stolen session can't redirect password resets to the attacker's address.
   * Google-linked accounts can't change or remove their email (it's how Google sign-in finds them).
   * A changed email invalidates outstanding password-reset links.
   * Email is not verified (deferred): anyone can claim an address nobody has registered.
   */
  async changeEmail(userId: string, rawEmail: unknown, currentPassword: unknown): Promise<UserRow> {
    if (rawEmail !== null && rawEmail !== undefined && typeof rawEmail !== 'string') {
      throw new AuthError('Email is invalid')
    }
    const wanted = typeof rawEmail === 'string' && rawEmail.trim() ? rawEmail : null
    if (wanted) {
      const invalid = validateEmail(wanted)
      if (invalid) throw new AuthError(invalid)
    }

    const user = await userModel.findById(userId)
    if (!user) throw new AuthError('Not authenticated', 401)

    await this.verifyCurrentPassword(user, currentPassword)

    if (user.google_id && (!wanted || normalizeEmail(wanted) !== user.email)) {
      throw new AuthError(wanted
        ? 'You signed in with Google, so your email can\'t be changed'
        : 'You signed in with Google, so your email can\'t be removed')
    }
    if ((wanted ? normalizeEmail(wanted) : null) === user.email) return user

    try {
      const row = await userModel.updateEmail(userId, wanted)
      if (!row) throw new AuthError('User not found', 404)
      await passwordResetModel.deleteUnusedForUser(userId)
      return row
    } catch (error) {
      if (error instanceof EmailTakenError) throw new AuthError(error.message)
      throw error
    }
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

    await this.verifyCurrentPassword(user, currentPassword)

    await userModel.updatePassword(userId, newPassword as string)
    await userModel.deleteSessions(userId, { except: currentSessionId })
  }
}

// Export singleton instance
export const authService = new AuthService()
