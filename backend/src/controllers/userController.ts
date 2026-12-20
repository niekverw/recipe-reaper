import { Request, Response } from 'express'
import { User } from '../types/user'
import { userModel, mapUserRowToUser, UsernameTakenError } from '../models/userModel'
import { normalizeUsername, validateUsernameFormat } from '../utils/usernameGenerator'
import { normalizeDisplayName, validateOptionalDisplayName } from '../utils/displayName'
import { authService, AuthError } from '../services/authService'
import { accountService } from '../services/accountService'
import { logger } from '../utils/logger'

type Availability = { available: boolean; reason?: string; current?: boolean }

/** `user` is undefined for signed-out callers (the signup form) */
async function checkAvailability(user: User | undefined, raw: unknown): Promise<Availability> {
  if (typeof raw !== 'string') return { available: false, reason: 'Username is required' }
  const username = normalizeUsername(raw)
  const invalid = validateUsernameFormat(username)
  if (invalid) return { available: false, reason: invalid }
  // Own exact name: nothing to change. A different capitalization of it is a valid edit.
  if (user && username === user.username) return { available: true, current: true }
  if (await userModel.usernameTaken(username, user?.id)) {
    return { available: false, reason: 'That username is already taken' }
  }
  return { available: true }
}

export const userController = {
  async usernameAvailable(req: Request, res: Response) {
    try {
      res.json(await checkAvailability(req.user as User | undefined, req.query.u))
    } catch (error) {
      logger.error('Username availability error:', error)
      res.status(500).json({ error: { message: 'Failed to check username' } })
    }
  },

  async usernameSuggestion(_req: Request, res: Response) {
    try {
      res.json({ username: await userModel.suggestUsername() })
    } catch (error) {
      logger.error('Username suggestion error:', error)
      res.status(500).json({ error: { message: 'Failed to generate a username' } })
    }
  },

  async changeDisplayName(req: Request, res: Response) {
    const user = req.user as User
    const raw = req.body?.displayName
    const invalid = validateOptionalDisplayName(raw)
    if (invalid) {
      return res.status(400).json({ error: { message: invalid } })
    }
    try {
      const row = await userModel.updateDisplayName(user.id, normalizeDisplayName(raw as string))
      if (!row) {
        return res.status(404).json({ error: { message: 'User not found' } })
      }
      res.json({ message: 'Name updated', displayName: row.display_name, user: mapUserRowToUser(row) })
    } catch (error) {
      logger.error('Change display name error:', error)
      res.status(500).json({ error: { message: 'Failed to update your name' } })
    }
  },

  async changeEmail(req: Request, res: Response) {
    const { email, currentPassword } = req.body ?? {}
    try {
      const row = await authService.changeEmail((req.user as User).id, email, currentPassword)
      res.json({ message: row.email ? 'Email updated' : 'Email removed', user: mapUserRowToUser(row) })
    } catch (error) {
      if (error instanceof AuthError) {
        return res.status(error.status).json({ error: { message: error.message, ...(error.code && { code: error.code }) } })
      }
      logger.error('Change email error:', error)
      res.status(500).json({ error: { message: 'Failed to update your email' } })
    }
  },

  async deleteAccount(req: Request, res: Response) {
    const { currentPassword, confirmUsername } = req.body ?? {}
    try {
      await accountService.deleteAccount((req.user as User).id, confirmUsername, currentPassword, req.session?.authAt)
    } catch (error) {
      if (error instanceof AuthError) {
        return res.status(error.status).json({ error: { message: error.message, ...(error.code && { code: error.code }) } })
      }
      logger.error('Delete account error:', error)
      return res.status(500).json({ error: { message: 'Failed to delete your account' } })
    }
    // The session row is already gone; this ends the passport session on this request and clears the cookie
    req.logout(() => {
      req.session?.destroy(() => {
        res.clearCookie('connect.sid')
        res.status(204).end()
      })
    })
  },

  async exportData(req: Request, res: Response) {
    const user = req.user as User
    try {
      const data = await accountService.exportData(user.id)
      res.setHeader('Content-Disposition', `attachment; filename="${accountService.exportFilename(data.profile.username)}"`)
      res.json(data)
    } catch (error) {
      if (error instanceof AuthError) {
        return res.status(error.status).json({ error: { message: error.message, ...(error.code && { code: error.code }) } })
      }
      logger.error('Export data error:', error)
      res.status(500).json({ error: { message: 'Failed to export your data' } })
    }
  },

  async changeUsername(req: Request, res: Response) {
    const user = req.user as User
    const raw = req.body?.username
    if (typeof raw !== 'string') {
      return res.status(400).json({ error: { message: 'Username is required' } })
    }
    const username = normalizeUsername(raw)
    const invalid = validateUsernameFormat(username)
    if (invalid) {
      return res.status(400).json({ error: { message: invalid } })
    }
    try {
      if (await userModel.usernameTaken(username, user.id)) {
        return res.status(409).json({ error: { message: 'That username is already taken' } })
      }
      const row = await userModel.updateUsername(user.id, username)
      if (!row) {
        return res.status(404).json({ error: { message: 'User not found' } })
      }
      res.json({ message: 'Username updated', username: row.username, user: mapUserRowToUser(row) })
    } catch (error) {
      if (error instanceof UsernameTakenError) {
        return res.status(409).json({ error: { message: error.message } })
      }
      logger.error('Change username error:', error)
      res.status(500).json({ error: { message: 'Failed to update username' } })
    }
  }
}
