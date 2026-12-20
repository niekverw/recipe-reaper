import request from 'supertest'
import sharp from 'sharp'
import { randomUUID } from 'crypto'
import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { PostgreSQLDatabase } from '../models/database-pg'
import { householdModel } from '../models/householdModel'
import { commentModel } from '../models/commentModel'
import { friendshipModel } from '../models/friendshipModel'
import { getUploadsDir } from '../services/imageService'
import { getCommentPhotosDir, commentPhotoPath } from '../services/commentPhotoService'
import { registerUser, TEST_PASSWORD } from './helpers/registerUser'

const db = () => PostgreSQLDatabase.getInstance()

/** Creates the files of an upload (all variants a real one has) and returns its uuid. */
function makeUpload(): string {
  const base = randomUUID()
  mkdirSync(getUploadsDir(), { recursive: true })
  for (const f of [`${base}.jpg`, `${base}.webp`, `${base}_small.jpg`, `${base}_medium.webp`]) {
    writeFileSync(join(getUploadsDir(), f), 'x')
  }
  return base
}
const uploadExists = (base: string) => existsSync(join(getUploadsDir(), `${base}.jpg`))

async function addRecipe(userId: string, opts: { base?: string; name?: string; householdId?: string | null } = {}) {
  const id = randomUUID()
  const image = opts.base ? `/uploads/${opts.base}.jpg` : null
  const sizes = opts.base ? JSON.stringify({ small: { url: `/uploads/${opts.base}_small.jpg` } }) : null
  await db().run(
    `INSERT INTO recipes (id, name, description, prep_time_minutes, servings, ingredients, instructions, image, image_sizes, user_id, household_id, original_text_input)
     VALUES ($1, $2, 'd', 5, 2, '[]', '[]', $3, $4, $5, $6, 'my pasted text')`,
    [id, opts.name ?? 'Soup', image, sizes, userId, opts.householdId ?? null])
  return id
}

const sessionCount = async (userId: string) =>
  Number((await db().get<{ n: string }>(`SELECT COUNT(*) AS n FROM session WHERE sess->'passport'->>'user' = $1`, [userId]))!.n)

describe('DELETE /api/users/me', () => {
  it('requires the right password and the username', async () => {
    const { agent, user } = await registerUser()
    const wrongPw = await agent.delete('/api/users/me').send({ currentPassword: 'nope-nope', confirmUsername: user.username })
    expect(wrongPw.status).toBe(400)
    expect(wrongPw.body.error.message).toBe('Current password is incorrect')
    const noPw = await agent.delete('/api/users/me').send({ confirmUsername: user.username })
    expect(noPw.status).toBe(400)
    const wrongName = await agent.delete('/api/users/me').send({ currentPassword: TEST_PASSWORD, confirmUsername: 'someone-else' })
    expect(wrongName.status).toBe(400)
    const missingName = await agent.delete('/api/users/me').send({ currentPassword: TEST_PASSWORD })
    expect(missingName.status).toBe(400)
    expect((await agent.get('/api/auth/profile')).status).toBe(200)
  })

  it('needs no password for Google-only accounts, and matches the username case-insensitively', async () => {
    const { agent, user } = await registerUser()
    await db().run(`UPDATE users SET password_hash = '' WHERE id = $1`, [user.id])
    const res = await agent.delete('/api/users/me').send({ confirmUsername: user.username.toUpperCase() })
    expect(res.status).toBe(204)
  })

  it('asks Google-only accounts to sign in again when the sign-in is older than 10 minutes', async () => {
    const { agent, user } = await registerUser()
    await db().run(`UPDATE users SET password_hash = '' WHERE id = $1`, [user.id])
    await db().run(
      `UPDATE session SET sess = jsonb_set(sess::jsonb, '{authAt}', to_jsonb($2::bigint))::text::json WHERE sess->'passport'->>'user' = $1`,
      [user.id, Date.now() - 11 * 60 * 1000])
    const res = await agent.delete('/api/users/me').send({ confirmUsername: user.username })
    expect(res.status).toBe(403)
    expect(res.body.error).toEqual({ message: 'Please sign in with Google again to delete your account', code: 'REAUTH_REQUIRED' })
    expect(await db().get('SELECT 1 FROM users WHERE id = $1', [user.id])).toBeDefined()
    // A session without any timestamp (signed in before this feature) is treated the same
    await db().run(`UPDATE session SET sess = (sess::jsonb - 'authAt')::text::json WHERE sess->'passport'->>'user' = $1`, [user.id])
    expect((await agent.delete('/api/users/me').send({ confirmUsername: user.username })).status).toBe(403)
  })

  it('requires sign-in', async () => {
    expect((await request((await import('../index')).app).delete('/api/users/me').send({})).status).toBe(401)
  })

  it('deletes everything, ends the session and keeps files a saved copy still uses', async () => {
    const { agent, user } = await registerUser()
    const { agent: friendAgent, user: friend } = await registerUser()
    const shared = makeUpload()
    const own = makeUpload()
    const commentPhoto = randomUUID()
    mkdirSync(getCommentPhotosDir(), { recursive: true })
    writeFileSync(commentPhotoPath(commentPhoto)!, 'x')
    const otherPhoto = randomUUID()
    writeFileSync(commentPhotoPath(otherPhoto)!, 'x')

    const withShared = await addRecipe(user.id, { base: shared })
    const withOwn = await addRecipe(user.id, { base: own })
    // The friend saved a copy of the first recipe: it shares the image files
    const copyId = await addRecipe(friend.id, { base: shared })
    await db().run('UPDATE recipes SET copied_from = $1 WHERE id = $2', [withShared, copyId])
    const friendRecipe = await addRecipe(friend.id)

    await commentModel.create(friendRecipe, user.id, 'my comment', commentPhoto)
    await commentModel.create(withOwn, friend.id, 'their comment on my recipe', otherPhoto)
    await db().run(
      `INSERT INTO shopping_lists (id, user_id, ingredient) VALUES ($1, $2, 'milk')`, [randomUUID(), user.id])
    await db().run(`INSERT INTO shopping_list_ops (op_id, user_id, response) VALUES ($1, $2, '{}')`, [randomUUID(), user.id])
    await db().run(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, now())`, [randomUUID(), user.id, randomUUID()])
    expect(await sessionCount(user.id)).toBeGreaterThan(0)

    const res = await agent.delete('/api/users/me').send({ currentPassword: TEST_PASSWORD, confirmUsername: user.username })
    expect(res.status).toBe(204)

    expect(await db().get('SELECT 1 FROM users WHERE id = $1', [user.id])).toBeUndefined()
    expect(await db().get('SELECT 1 FROM recipes WHERE user_id = $1', [user.id])).toBeUndefined()
    expect(await db().get('SELECT 1 FROM recipe_comments WHERE user_id = $1 OR recipe_id = $2', [user.id, withOwn])).toBeUndefined()
    expect(await db().get('SELECT 1 FROM shopping_lists WHERE user_id = $1', [user.id])).toBeUndefined()
    expect(await db().get('SELECT 1 FROM shopping_list_ops WHERE user_id = $1', [user.id])).toBeUndefined()
    expect(await db().get('SELECT 1 FROM password_reset_tokens WHERE user_id = $1', [user.id])).toBeUndefined()
    expect(await sessionCount(user.id)).toBe(0)
    expect((await agent.get('/api/auth/profile')).status).toBe(401)

    // Files: the unshared upload and both comment photos are gone; the saved copy keeps its image
    expect(uploadExists(own)).toBe(false)
    expect(existsSync(join(getUploadsDir(), `${own}_small.jpg`))).toBe(false)
    expect(uploadExists(shared)).toBe(true)
    expect(existsSync(commentPhotoPath(commentPhoto)!)).toBe(false)
    expect(existsSync(commentPhotoPath(otherPhoto)!)).toBe(false)
    const copy = await db().get<{ copied_from: string | null }>('SELECT copied_from FROM recipes WHERE id = $1', [copyId])
    expect(copy).toBeDefined()
    expect(copy!.copied_from).toBeNull()
    expect((await friendAgent.get('/api/auth/profile')).status).toBe(200)
  })

  it('deletes the household with the last member, but keeps it while others remain', async () => {
    const { agent: a, user: userA } = await registerUser()
    const { agent: b, user: userB } = await registerUser()
    const { agent: c, user: userC } = await registerUser()
    const household = await householdModel.create({ name: 'Home' }, userA.id)
    await householdModel.addMember(household.id, userB.id)
    const friendHousehold = await householdModel.ensureHousehold(userC.id)
    await friendshipModel.request(household.id, friendHousehold, userA.id)
    await addRecipe(userB.id, { householdId: household.id })

    await a.delete('/api/users/me').send({ currentPassword: TEST_PASSWORD, confirmUsername: userA.username }).expect(204)
    expect(await db().get('SELECT 1 FROM households WHERE id = $1', [household.id])).toBeDefined()
    expect((await db().get<{ household_id: string }>('SELECT household_id FROM users WHERE id = $1', [userB.id]))!.household_id).toBe(household.id)

    await b.delete('/api/users/me').send({ currentPassword: TEST_PASSWORD, confirmUsername: userB.username }).expect(204)
    expect(await db().get('SELECT 1 FROM households WHERE id = $1', [household.id])).toBeUndefined()
    expect(await db().get('SELECT 1 FROM household_friendships WHERE household_a = $1 OR household_b = $1', [household.id])).toBeUndefined()
    // The other side is untouched
    expect(await db().get('SELECT 1 FROM households WHERE id = $1', [friendHousehold])).toBeDefined()
    expect((await c.get('/api/auth/profile')).status).toBe(200)
    expect(userC.id).toBeTruthy()
  })

  it('hands the household over to the earliest remaining member and drops other leavers\' stale shared items', async () => {
    const { agent: a, user: userA } = await registerUser()
    const { agent: b, user: userB } = await registerUser()
    const { user: userC } = await registerUser()
    const household = await householdModel.create({ name: 'Home' }, userA.id)
    await householdModel.addMember(household.id, userB.id)
    await householdModel.addMember(household.id, userC.id)
    await db().run(`INSERT INTO shopping_lists (id, user_id, household_id, ingredient) VALUES ($1, $2, $3, 'bs item')`, [randomUUID(), userB.id, household.id])

    await a.delete('/api/users/me').send({ currentPassword: TEST_PASSWORD, confirmUsername: userA.username }).expect(204)
    // another member's items on the shared list survive
    expect(await db().get('SELECT 1 FROM shopping_lists WHERE user_id = $1', [userB.id])).toBeDefined()
    const row = await db().get<{ created_by: string }>('SELECT created_by FROM households WHERE id = $1', [household.id])
    expect(row!.created_by).toBe(userB.id)
    const regen = await b.post('/api/households/regenerate-invite')
    expect(regen.status).toBe(200)
  })

  it('deletes legacy .heic/.jpeg variants of the photos too', async () => {
    const { agent, user } = await registerUser()
    const base = makeUpload()
    const legacy = [`${base}.heic`, `${base}_large.heic`, `${base}_small.jpeg`, `${base}_large.jpg`]
    legacy.forEach(f => writeFileSync(join(getUploadsDir(), f), 'x'))
    const other = makeUpload() // another user's file must not match
    await addRecipe(user.id, { base })
    await agent.delete('/api/users/me').send({ currentPassword: TEST_PASSWORD, confirmUsername: user.username }).expect(204)
    for (const f of [...legacy, `${base}.jpg`, `${base}_medium.webp`]) expect(existsSync(join(getUploadsDir(), f))).toBe(false)
    expect(uploadExists(other)).toBe(true)
  })
})

describe('GET /api/users/me/export', () => {
  it('returns the user\'s data as a download, without password hash or other members\' emails', async () => {
    const mateEmail = `mate-${randomUUID()}@example.com`
    const { agent, user } = await registerUser({ email: `me-${randomUUID()}@example.com` })
    const { user: mate } = await registerUser({ email: mateEmail })
    const household = await householdModel.create({ name: 'Home' }, user.id)
    await householdModel.addMember(household.id, mate.id)
    const base = makeUpload()
    const recipeId = await addRecipe(user.id, { base, name: 'Stew' })
    const photo = randomUUID()
    await commentModel.create(recipeId, user.id, 'hello', photo)
    await db().run(`INSERT INTO shopping_lists (id, user_id, household_id, ingredient) VALUES ($1, $2, $3, 'flour')`, [randomUUID(), user.id, household.id])
    await db().run(`INSERT INTO shopping_lists (id, user_id, household_id, ingredient) VALUES ($1, $2, $3, 'mates item')`, [randomUUID(), mate.id, household.id])

    const res = await agent.get('/api/users/me/export')
    expect(res.status).toBe(200)
    expect(res.headers['content-disposition']).toMatch(
      new RegExp(`^attachment; filename="recipe-reaper-export-${user.username}-\\d{4}-\\d{2}-\\d{2}\\.json"$`))
    const body = res.body
    expect(body.profile).toMatchObject({ username: user.username, email: user.email, hasPassword: true, googleId: null })
    expect(body.note).toMatch(/linked, not embedded/)
    expect(body.household.members.map((m: any) => m.username).sort()).toEqual([user.username, mate.username].sort())
    expect(body.recipes).toHaveLength(1)
    expect(body.recipes[0]).toMatchObject({ name: 'Stew', originalTextInput: 'my pasted text', ingredients: [] })
    expect(body.recipes[0].imageFiles).toEqual(expect.arrayContaining([`${base}.jpg`, `${base}_small.jpg`]))
    expect(body.shoppingList.map((i: any) => i.ingredient)).toEqual(['flour'])
    const commentId = body.comments[0].id
    expect(body.comments).toEqual([expect.objectContaining({ body: 'hello', recipeName: 'Stew', photo: `/api/comments/${commentId}/image` })])
    expect(body.imageFiles.commentPhotos).toEqual([`/api/comments/${commentId}/image`])
    expect(body.imageFiles.recipeImages).toContain(`/uploads/${base}.jpg`)

    const raw = res.text
    expect(raw).not.toMatch(/password_?hash|passwordHash|\$2[aby]\$/)
    expect(raw).not.toContain(mateEmail)
  })

  it('requires sign-in', async () => {
    const { app } = await import('../index')
    expect((await request(app).get('/api/users/me/export')).status).toBe(401)
  })
})

describe('EXIF stripping before AI', () => {
  it('removes EXIF/GPS metadata and applies the orientation', async () => {
    const { imageService } = await import('../services/imageService')
    const withExif = await sharp({ create: { width: 40, height: 20, channels: 3, background: { r: 200, g: 0, b: 0 } } })
      .jpeg()
      .withMetadata({ orientation: 6, exif: { IFD0: { Copyright: 'secret-owner' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '52/1 22/1 0/1' } } })
      .toBuffer()
    expect((await sharp(withExif).metadata()).exif).toBeDefined()
    expect(withExif.includes(Buffer.from('secret-owner'))).toBe(true)

    const out = await imageService.processForAi(withExif)
    const meta = await sharp(out).metadata()
    expect(meta.exif).toBeUndefined()
    expect(out.includes(Buffer.from('secret-owner'))).toBe(false)
    // Orientation 6 = rotate 90°: the landscape 40x20 becomes portrait 20x40
    expect([meta.width, meta.height]).toEqual([20, 40])
    expect(meta.format).toBe('jpeg')
  })
})
