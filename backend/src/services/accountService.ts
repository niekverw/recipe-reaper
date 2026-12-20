import { accountModel } from '../models/accountModel'
import { recipeModel } from '../models/recipeModel'
import { userModel, mapUserRowToUser } from '../models/userModel'
import { authService, AuthError } from './authService'
import { imageService, imageBasesIn, imageFilesIn } from './imageService'
import { commentPhotoService } from './commentPhotoService'
import { logger } from '../utils/logger'

/** How recent a sign-in must be to delete a passwordless (Google-only) account */
const RECENT_SIGN_IN_MS = 10 * 60 * 1000

const camel = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())

/** Row with camelCase keys; `jsonFields` hold JSON text and are parsed (left as-is if they don't parse). */
function toExportRow(row: Record<string, unknown>, jsonFields: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    let v = value
    if (jsonFields.includes(key) && typeof v === 'string') {
      try { v = JSON.parse(v) } catch { /* keep the raw text */ }
    }
    out[camel(key)] = v
  }
  return out
}

export const accountService = {
  /**
   * Permanently deletes the user's account and everything it owns (see accountModel.deleteAccount),
   * then removes the files that no longer belong to anyone. Upload files shared with another recipe
   * (a friend's saved copy) are kept.
   */
  async deleteAccount(userId: string, confirmUsername: unknown, currentPassword: unknown, authAt?: number): Promise<void> {
    const user = await userModel.findById(userId)
    if (!user) throw new AuthError('Not authenticated', 401)
    if (typeof confirmUsername !== 'string' || confirmUsername.trim().toLowerCase() !== user.username.toLowerCase()) {
      throw new AuthError('Type your username to confirm')
    }
    await authService.verifyCurrentPassword(user, currentPassword)
    // No password to check (Google-only): the sign-in itself must be recent, so a stolen/left-open session can't delete the account
    if (!user.password_hash && !(typeof authAt === 'number' && Date.now() - authAt <= RECENT_SIGN_IN_MS)) {
      throw new AuthError('Please sign in with Google again to delete your account', 403, 'REAUTH_REQUIRED')
    }

    const { recipeImageTexts, commentImageIds } = await accountModel.deleteAccount(userId)

    // File cleanup happens after the commit; a failure here must not undo (or fail) the deletion,
    // and one failing file must not stop the others (errors are collected and logged).
    const failures: string[] = []
    const note = (what: string, error: unknown) => {
      failures.push(what)
      logger.error(`Account deleted, but removing ${what} failed:`, error)
    }
    let bases: string[] = []
    try {
      const all = imageBasesIn(...recipeImageTexts)
      const stillUsed = await recipeModel.referencedImageBases(all)
      bases = all.filter(b => !stillUsed.has(b))
    } catch (error) {
      note('uploads (lookup of files still in use)', error)
    }
    await Promise.all([
      ...bases.map(async base => {
        try {
          const { failed } = await imageService.deleteAllVariants(base)
          failed.forEach(f => note(`upload ${f.file}`, f.error))
        } catch (error) { note(`upload ${base}`, error) }
      }),
      commentPhotoService.remove(commentImageIds).catch(error => note('comment photos', error))
    ])
    if (failures.length > 0) logger.error(`Account cleanup left ${failures.length} file problem(s): ${failures.join(', ')}`)
  },

  /** Everything stored about the user, as plain JSON (no password hash, no other members' emails). */
  async exportData(userId: string) {
    const user = await userModel.findById(userId)
    if (!user) throw new AuthError('Not authenticated', 401)
    const data = await accountModel.collectExport(userId, user.household_id)

    const recipes = data.recipes.map(row => {
      const recipe = toExportRow(row, ['ingredients', 'instructions', 'tags', 'image_sizes'])
      return { ...recipe, imageFiles: imageFilesIn(String(row.image ?? ''), String(row.image_sizes ?? '')) }
    })
    const commentPhotoUrl = (commentId: unknown) => `/api/comments/${commentId}/image`

    return {
      exportedAt: new Date().toISOString(),
      note: 'Photos are linked, not embedded: recipe photos are public addresses (open them on the app\'s own site), comment photos only open while you are signed in.',
      profile: (() => {
        const { id, username, email, displayName, hasPassword, defaultTranslationLanguage } = mapUserRowToUser(user)
        return {
          id, username, email, displayName, hasPassword, defaultTranslationLanguage: defaultTranslationLanguage ?? null,
          googleId: user.google_id ?? null,
          googleLinked: Boolean(user.google_id),
          createdAt: user.created_at,
          updatedAt: user.updated_at
        }
      })(),
      household: data.household
        ? {
            id: data.household.id,
            name: data.household.name,
            createdAt: data.household.created_at,
            members: data.members.map(m => ({ username: m.username, displayName: m.display_name }))
          }
        : null,
      recipes,
      shoppingList: data.shoppingList.map(row => toExportRow(row)),
      comments: data.comments.map(row => {
        const { imageId, ...rest } = toExportRow(row)
        return { ...rest, photo: imageId ? commentPhotoUrl(row.id) : null }
      }),
      friendships: data.friendships.map(row => toExportRow(row)),
      imageFiles: {
        recipeImages: [...new Set(recipes.flatMap(r => r.imageFiles))].map(f => `/uploads/${f}`),
        commentPhotos: data.comments.filter(c => c.image_id).map(c => commentPhotoUrl(c.id))
      }
    }
  },

  exportFilename(username: string, now = new Date()): string {
    return `recipe-reaper-export-${username}-${now.toISOString().slice(0, 10)}.json`
  }
}
