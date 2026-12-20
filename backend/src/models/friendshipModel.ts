import { randomUUID } from 'crypto'
import { PostgreSQLDatabase } from './database-pg'

/** An expected failure with the HTTP status and a message that is safe to show to the user. */
export class FriendshipError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export interface MemberPublic { username: string }
export interface MemberFriend extends MemberPublic { displayName: string }

export interface FriendEntry {
  id: string
  householdId: string
  householdName: string
  members: MemberFriend[]
  since: string | null
}
export interface IncomingRequest {
  id: string
  householdName: string
  username: string
  createdAt: string
}
export interface OutgoingRequest {
  id: string
  members: MemberPublic[]
  createdAt: string
}
export interface SearchResult {
  username: string
  status: 'none' | 'outgoing' | 'incoming'
  requestId?: string
}
export interface Suggestion {
  username: string
  members: MemberPublic[]
  viaHouseholdName: string
}

interface FriendshipRow {
  id: string
  household_a: string
  household_b: string
  status: 'pending' | 'accepted'
  requested_by_household: string
  requested_by_user: string | null
  created_at: string
  responded_at: string | null
}

const db = () => PostgreSQLDatabase.getInstance()

// Plain code-unit order, the same order the table's CHECK enforces (COLLATE "C")
function orderPair(x: string, y: string): [string, string] {
  return x < y ? [x, y] : [y, x]
}

/** Members of the given households, oldest first. Only usernames and display names; never emails. */
async function membersOf(householdIds: string[]): Promise<Map<string, MemberFriend[]>> {
  const map = new Map<string, MemberFriend[]>()
  if (householdIds.length === 0) return map
  const rows = await db().all<{ household_id: string; username: string; display_name: string }>(
    `SELECT household_id, username, display_name FROM users
     WHERE household_id = ANY($1) ORDER BY created_at ASC, id ASC`,
    [householdIds]
  )
  for (const r of rows) {
    const list = map.get(r.household_id) ?? []
    list.push({ username: r.username, displayName: r.display_name })
    map.set(r.household_id, list)
  }
  return map
}

const usernamesOnly = (list: MemberFriend[] = []): MemberPublic[] => list.map(m => ({ username: m.username }))

export const friendshipModel = {
  async findBetween(h1: string, h2: string): Promise<FriendshipRow | undefined> {
    const [a, b] = orderPair(h1, h2)
    return db().get<FriendshipRow>(
      'SELECT * FROM household_friendships WHERE household_a = $1 AND household_b = $2', [a, b]
    )
  },

  async findById(id: string): Promise<FriendshipRow | undefined> {
    return db().get<FriendshipRow>('SELECT * FROM household_friendships WHERE id = $1', [id])
  },

  async areFriends(h1: string, h2: string): Promise<boolean> {
    if (!h1 || !h2 || h1 === h2) return false
    const row = await this.findBetween(h1, h2)
    return row?.status === 'accepted'
  },

  /** Of `ids`, the households whose members' display names the viewer may see: their own and their friends'. */
  async nameVisibleHouseholds(viewerHouseholdId: string | undefined, ids: Array<string | null | undefined>): Promise<Set<string>> {
    const visible = new Set<string>()
    if (!viewerHouseholdId) return visible
    for (const id of new Set(ids.filter((h): h is string => Boolean(h)))) {
      if (id === viewerHouseholdId || await this.areFriends(viewerHouseholdId, id)) visible.add(id)
    }
    return visible
  },

  async list(householdId: string): Promise<{ friends: FriendEntry[]; incoming: IncomingRequest[]; outgoing: OutgoingRequest[] }> {
    const rows = await db().all<FriendshipRow & { other_id: string; other_name: string }>(
      `SELECT f.*, h.id AS other_id, h.name AS other_name
       FROM household_friendships f
       JOIN households h ON h.id = CASE WHEN f.household_a = $1 THEN f.household_b ELSE f.household_a END
       WHERE f.household_a = $1 OR f.household_b = $1
       ORDER BY f.created_at DESC, f.id`,
      [householdId]
    )
    const members = await membersOf(rows.map(r => r.other_id))

    const friends: FriendEntry[] = []
    const incoming: IncomingRequest[] = []
    const outgoing: OutgoingRequest[] = []
    for (const r of rows) {
      const list = members.get(r.other_id) ?? []
      if (list.length === 0) continue // household with nobody in it never shows up
      if (r.status === 'accepted') {
        friends.push({ id: r.id, householdId: r.other_id, householdName: r.other_name, members: list, since: r.responded_at })
      } else if (r.requested_by_household === householdId) {
        outgoing.push({ id: r.id, members: usernamesOnly(list), createdAt: r.created_at })
      } else {
        // The sender chose to contact us, so their household name is shown (their usernames only)
        let username = list[0].username
        if (r.requested_by_user) {
          const requester = await db().get<{ username: string; household_id: string | null }>(
            'SELECT username, household_id FROM users WHERE id = $1', [r.requested_by_user]
          )
          if (requester && requester.household_id === r.other_id) username = requester.username
        }
        incoming.push({ id: r.id, householdName: r.other_name, username, createdAt: r.created_at })
      }
    }
    friends.sort((x, y) => x.householdName.localeCompare(y.householdName))
    return { friends, incoming, outgoing }
  },

  /** A household as seen by one of its friends: name plus members (username and display name). */
  async getFriendHousehold(householdId: string): Promise<{ id: string; name: string; members: MemberFriend[] } | null> {
    const h = await db().get<{ id: string; name: string }>('SELECT id, name FROM households WHERE id = $1', [householdId])
    if (!h) return null
    const members = await membersOf([householdId])
    return { id: h.id, name: h.name, members: members.get(householdId) ?? [] }
  },

  /** Send a request from `myHousehold` to `targetHousehold`. */
  async request(myHousehold: string, targetHousehold: string, userId: string): Promise<{ id: string }> {
    if (myHousehold === targetHousehold) {
      throw new FriendshipError(400, "That's your own household")
    }
    const [a, b] = orderPair(myHousehold, targetHousehold)
    const inserted = await db().get<{ id: string }>(
      `INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household, requested_by_user)
       VALUES ($1, $2, $3, 'pending', $4, $5)
       ON CONFLICT (household_a, household_b) DO NOTHING
       RETURNING id`,
      [randomUUID(), a, b, myHousehold, userId]
    )
    if (inserted) return inserted

    // A row already exists (possibly created a moment ago by a crossed request): say which case it is
    const existing = await this.findBetween(myHousehold, targetHousehold)
    if (existing?.status === 'accepted') throw new FriendshipError(409, "You're already friends")
    if (existing && existing.requested_by_household === myHousehold) {
      throw new FriendshipError(409, 'You already sent a friend request')
    }
    throw new FriendshipError(409, 'They already sent you a request \u2014 accept it in your Friends tab')
  },

  /** Instant friendship through a friend link; also settles a pending request in either direction. */
  async connectByLink(myHousehold: string, targetHousehold: string, userId: string): Promise<void> {
    if (myHousehold === targetHousehold) {
      throw new FriendshipError(400, "That's your own household")
    }
    const [a, b] = orderPair(myHousehold, targetHousehold)
    const row = await db().get<{ id: string }>(
      `INSERT INTO household_friendships (id, household_a, household_b, status, requested_by_household, requested_by_user, responded_at)
       VALUES ($1, $2, $3, 'accepted', $4, $5, now())
       ON CONFLICT (household_a, household_b)
       DO UPDATE SET status = 'accepted', responded_at = now()
       WHERE household_friendships.status = 'pending'
       RETURNING id`,
      [randomUUID(), a, b, myHousehold, userId]
    )
    if (!row) throw new FriendshipError(409, "You're already friends")
  },

  /** Only the receiving household may accept. Rows of other households look like they don't exist. */
  async accept(requestId: string, myHousehold: string): Promise<void> {
    const row = await this.findById(requestId)
    if (!row || (row.household_a !== myHousehold && row.household_b !== myHousehold)) {
      throw new FriendshipError(404, 'Friend request not found')
    }
    if (row.status !== 'pending') throw new FriendshipError(409, "You're already friends")
    if (row.requested_by_household === myHousehold) {
      throw new FriendshipError(403, 'Only the household that received the request can accept it')
    }
    const updated = await db().get<{ id: string }>(
      `UPDATE household_friendships SET status = 'accepted', responded_at = now()
       WHERE id = $1 AND status = 'pending' AND requested_by_household <> $2 RETURNING id`,
      [requestId, myHousehold]
    )
    if (!updated) throw new FriendshipError(409, "You're already friends")
  },

  /** Receiver declines or sender cancels. Accepted friendships are removed with unfriend instead. */
  async decline(requestId: string, myHousehold: string): Promise<void> {
    const deleted = await db().get<{ id: string }>(
      `DELETE FROM household_friendships
       WHERE id = $1 AND status = 'pending' AND (household_a = $2 OR household_b = $2) RETURNING id`,
      [requestId, myHousehold]
    )
    if (!deleted) throw new FriendshipError(404, 'Friend request not found')
  },

  /**
   * Removes an accepted friendship and, in the same transaction, gives the removing household a new friend code,
   * so an old /f/ or ?f= link can't make the two friends again. Other friends keep access (it follows the friendship,
   * not the code). Declining or cancelling a request leaves the code alone: nobody gained access.
   */
  async unfriend(myHousehold: string, otherHousehold: string): Promise<void> {
    const [a, b] = orderPair(myHousehold, otherHousehold)
    await db().transaction(async (client) => {
      const deleted = await client.query(
        `DELETE FROM household_friendships WHERE household_a = $1 AND household_b = $2 AND status = 'accepted' RETURNING id`,
        [a, b]
      )
      if (deleted.rowCount === 0) throw new FriendshipError(404, 'Friend not found')
      await client.query(
        `UPDATE households SET friend_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 20) WHERE id = $1`,
        [myHousehold]
      )
    })
  },

  /** Friends of my friends that I have no friendship or request with, at most `limit`. */
  async suggestions(myHousehold: string, limit = 5): Promise<Suggestion[]> {
    const rows = await db().all<{ id: string; via_name: string }>(
      `WITH mine AS (
         SELECT CASE WHEN household_a = $1 THEN household_b ELSE household_a END AS id, status
         FROM household_friendships WHERE household_a = $1 OR household_b = $1
       ), candidates AS (
         SELECT CASE WHEN f.household_a = m.id THEN f.household_b ELSE f.household_a END AS id, m.id AS via
         FROM mine m
         JOIN household_friendships f ON f.status = 'accepted' AND (f.household_a = m.id OR f.household_b = m.id)
         WHERE m.status = 'accepted'
       )
       SELECT DISTINCT ON (c.id) c.id, vh.name AS via_name
       FROM candidates c
       JOIN households vh ON vh.id = c.via
       WHERE c.id <> $1
         AND c.id NOT IN (SELECT id FROM mine)
         AND EXISTS (SELECT 1 FROM users u WHERE u.household_id = c.id)
       ORDER BY c.id, vh.name
       LIMIT $2`,
      [myHousehold, limit]
    )
    const members = await membersOf(rows.map(r => r.id))
    return rows.map(r => {
      const list = usernamesOnly(members.get(r.id))
      return { username: list[0].username, members: list, viaHouseholdName: r.via_name }
    })
  },

  /** Prefix search on usernames. Skips me, my household and existing friends. */
  async searchUsers(prefix: string, userId: string, myHousehold: string | null, limit = 10): Promise<SearchResult[]> {
    const pattern = prefix.replace(/[\\%_]/g, '\\$&') + '%'
    const rows = await db().all<{ username: string; status: string | null; friendship_id: string | null; requested_by_household: string | null }>(
      `SELECT u.username, f.status, f.id AS friendship_id, f.requested_by_household
       FROM users u
       LEFT JOIN household_friendships f
         ON $3::text IS NOT NULL AND u.household_id IS NOT NULL
        AND ((f.household_a = $3 AND f.household_b = u.household_id) OR (f.household_b = $3 AND f.household_a = u.household_id))
       WHERE lower(u.username) LIKE $1 ESCAPE '\\'
         AND u.id <> $2
         AND ($3::text IS NULL OR u.household_id IS DISTINCT FROM $3)
         AND (f.status IS NULL OR f.status = 'pending')
       ORDER BY lower(u.username)
       LIMIT $4`,
      [pattern, userId, myHousehold, limit]
    )
    return rows.map(r => {
      if (!r.friendship_id) return { username: r.username, status: 'none' as const }
      return {
        username: r.username,
        status: r.requested_by_household === myHousehold ? 'outgoing' as const : 'incoming' as const,
        requestId: r.friendship_id
      }
    })
  },

  async findHouseholdByUsername(username: string): Promise<{ userId: string; householdId: string | null } | null> {
    const row = await db().get<{ id: string; household_id: string | null }>(
      'SELECT id, household_id FROM users WHERE lower(username) = $1', [username]
    )
    return row ? { userId: row.id, householdId: row.household_id } : null
  },

  /** Friend-link preview: household name and member usernames. Nothing else. */
  async previewByCode(code: string): Promise<{ householdId: string; name: string; members: MemberPublic[] } | null> {
    const h = await db().get<{ id: string; name: string }>('SELECT id, name FROM households WHERE friend_code = $1', [code])
    if (!h) return null
    const members = usernamesOnly((await membersOf([h.id])).get(h.id))
    if (members.length === 0) return null
    return { householdId: h.id, name: h.name, members }
  },

  async getFriendCode(householdId: string): Promise<string> {
    const row = await db().get<{ friend_code: string }>('SELECT friend_code FROM households WHERE id = $1', [householdId])
    if (!row) throw new FriendshipError(404, 'Household not found')
    return row.friend_code
  }
}
