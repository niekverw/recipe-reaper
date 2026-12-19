import { Request, Response } from 'express'
import { User } from '../types/user'
import { friendshipModel, FriendshipError } from '../models/friendshipModel'
import { householdModel } from '../models/householdModel'
import { recipeModel } from '../models/recipeModel'
import { normalizeUsername } from '../utils/usernameGenerator'
import { getFrontendUrl } from '../utils/frontendUrl'
import { logger } from '../utils/logger'

function fail(res: Response, error: unknown, fallback: string) {
  if (error instanceof FriendshipError) {
    return res.status(error.status).json({ error: { message: error.message } })
  }
  logger.error(`${fallback}:`, error)
  return res.status(500).json({ error: { message: fallback } })
}

const notFound = (res: Response, message: string) => res.status(404).json({ error: { message } })

// Friend codes are 20 lowercase hex characters; anything else can't exist
function cleanCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toLowerCase()
  return /^[a-z0-9]{1,64}$/.test(code) ? code : null
}

export const friendController = {
  // GET /api/friends - { friends, incoming, outgoing }. Never creates a household.
  async list(req: Request, res: Response) {
    try {
      const user = req.user as User
      if (!user.householdId) return res.json({ friends: [], incoming: [], outgoing: [] })
      res.json(await friendshipModel.list(user.householdId))
    } catch (error) {
      fail(res, error, 'Failed to load friends')
    }
  },

  // POST /api/friends/requests { username }
  async sendRequest(req: Request, res: Response) {
    try {
      const user = req.user as User
      const raw = req.body?.username
      if (typeof raw !== 'string' || !raw.trim()) {
        return res.status(400).json({ error: { message: 'Username is required' } })
      }
      const username = normalizeUsername(raw.replace(/^@/, ''))
      const target = await friendshipModel.findHouseholdByUsername(username)
      if (!target) return notFound(res, 'User not found')
      if (target.userId === user.id) {
        return res.status(400).json({ error: { message: "You can't add yourself as a friend" } })
      }

      const myHousehold = await householdModel.ensureHousehold(user.id)
      const targetHousehold = await householdModel.ensureHousehold(target.userId)
      const created = await friendshipModel.request(myHousehold, targetHousehold, user.id)
      res.status(201).json({ message: 'Friend request sent', request: { id: created.id, status: 'pending' } })
    } catch (error) {
      fail(res, error, 'Failed to send friend request')
    }
  },

  // POST /api/friends/requests/:id/accept
  async accept(req: Request, res: Response) {
    try {
      const user = req.user as User
      if (!user.householdId) return notFound(res, 'Friend request not found')
      await friendshipModel.accept(req.params.id, user.householdId)
      res.json({ message: 'Friend request accepted' })
    } catch (error) {
      fail(res, error, 'Failed to accept friend request')
    }
  },

  // POST /api/friends/requests/:id/decline (receiver declines, sender cancels)
  async decline(req: Request, res: Response) {
    try {
      const user = req.user as User
      if (!user.householdId) return notFound(res, 'Friend request not found')
      await friendshipModel.decline(req.params.id, user.householdId)
      res.json({ message: 'Friend request removed' })
    } catch (error) {
      fail(res, error, 'Failed to decline friend request')
    }
  },

  // DELETE /api/friends/:householdId
  async unfriend(req: Request, res: Response) {
    try {
      const user = req.user as User
      if (!user.householdId) return notFound(res, 'Friend not found')
      await friendshipModel.unfriend(user.householdId, req.params.householdId)
      res.json({ message: 'Friend removed' })
    } catch (error) {
      fail(res, error, 'Failed to remove friend')
    }
  },

  // GET /api/friends/code - { code, link }
  async getCode(req: Request, res: Response) {
    try {
      const user = req.user as User
      const householdId = await householdModel.ensureHousehold(user.id)
      const code = await friendshipModel.getFriendCode(householdId)
      res.json({ code, link: `${getFrontendUrl()}/f/${code}` })
    } catch (error) {
      fail(res, error, 'Failed to get friend code')
    }
  },

  // GET /api/friends/link/:code - anonymous allowed. Name + member usernames, and the viewer's relationship if signed in.
  async previewLink(req: Request, res: Response) {
    try {
      const code = cleanCode(req.params.code)
      const preview = code ? await friendshipModel.previewByCode(code) : null
      if (!preview) return notFound(res, 'Friend link not found')

      const user = req.user as User | undefined
      let relationship: 'own' | 'friends' | 'incoming' | 'outgoing' | 'none' | null = null
      if (user) {
        relationship = 'none'
        if (user.householdId === preview.householdId) {
          relationship = 'own'
        } else if (user.householdId) {
          const row = await friendshipModel.findBetween(user.householdId, preview.householdId)
          if (row) {
            relationship = row.status === 'accepted' ? 'friends'
              : row.requested_by_household === user.householdId ? 'outgoing' : 'incoming'
          }
        }
      }
      res.json({ household: { name: preview.name, members: preview.members }, relationship })
    } catch (error) {
      fail(res, error, 'Failed to load friend link')
    }
  },

  // POST /api/friends/link/:code - instant friendship
  async acceptLink(req: Request, res: Response) {
    try {
      const user = req.user as User
      const code = cleanCode(req.params.code)
      const preview = code ? await friendshipModel.previewByCode(code) : null
      if (!preview) return notFound(res, 'Friend link not found')

      const myHousehold = await householdModel.ensureHousehold(user.id)
      await friendshipModel.connectByLink(myHousehold, preview.householdId, user.id)
      res.status(201).json({
        message: 'You are now friends',
        friend: { householdId: preview.householdId, householdName: preview.name, members: preview.members }
      })
    } catch (error) {
      fail(res, error, 'Failed to add friend')
    }
  },

  // GET /api/friends/suggestions
  async suggestions(req: Request, res: Response) {
    try {
      const user = req.user as User
      if (!user.householdId) return res.json({ suggestions: [] })
      res.json({ suggestions: await friendshipModel.suggestions(user.householdId, 5) })
    } catch (error) {
      fail(res, error, 'Failed to load suggestions')
    }
  },

  // GET /api/friends/:householdId/recipes?limit=&offset= - the friend's page
  async friendRecipes(req: Request, res: Response) {
    try {
      const user = req.user as User
      const { householdId } = req.params
      if (!user.householdId || !(await friendshipModel.areFriends(user.householdId, householdId))) {
        return notFound(res, 'Friend not found')
      }
      const household = await friendshipModel.getFriendHousehold(householdId)
      if (!household) return notFound(res, 'Friend not found')

      const limit = Math.min(Math.max(parseInt(req.query.limit as string, 10) || 20, 1), 100)
      const offset = Math.max(parseInt(req.query.offset as string, 10) || 0, 0)
      // Only shareable recipes of that household can match; the viewer is passed so tiles know what is already saved
      const { recipes, total } = await recipeModel.findPage(
        { friendHouseholdId: householdId, userId: user.id, householdId: user.householdId, limit, offset }, true)
      res.json({ household, recipes, total })
    } catch (error) {
      fail(res, error, 'Failed to load friend recipes')
    }
  },

  // GET /api/users/search?q= - prefix match on username, 2+ characters
  async searchUsers(req: Request, res: Response) {
    try {
      const user = req.user as User
      const q = typeof req.query.q === 'string' ? normalizeUsername(req.query.q.replace(/^@/, '')) : ''
      // Too short (or longer than any username can be): nothing to match
      if (q.length < 2 || q.length > 24) return res.json({ results: [] })
      res.json({ results: await friendshipModel.searchUsers(q, user.id, user.householdId ?? null) })
    } catch (error) {
      fail(res, error, 'Failed to search users')
    }
  }
}
