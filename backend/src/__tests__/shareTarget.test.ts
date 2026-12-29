import request from 'supertest'
import { app } from '../index'

const post = (fields: Record<string, string>, origin = 'null') =>
  request(app).post('/share-target').set('Origin', origin).type('form').send(fields)
const params = (location: string) => new URL(location, 'http://app.test').searchParams

describe('POST /share-target (installed apps with the old manifest)', () => {
  it.each(['null', 'https://somewhere.else', 'android-app://com.example'])(
    'redirects a signed-out form post with Origin %s to the app page', async (origin) => {
      const res = await post({ url: 'https://a.test/soup?x=1&y=2', text: 'Sóup 🍲', title: 'Soup' }, origin).expect(303)
      expect(res.headers.location.startsWith('/share-target?')).toBe(true)
      expect(Object.fromEntries(params(res.headers.location))).toEqual({
        url: 'https://a.test/soup?x=1&y=2', text: 'Sóup 🍲', title: 'Soup'
      })
      expect(res.headers['set-cookie']).toBeUndefined()
    })

  it('drops unknown and repeated fields', async () => {
    const res = await request(app).post('/share-target').type('form').send('text=a&text=b&next=https://evil.test&url=u')
      .expect(303)
    expect(res.headers.location).toBe('/share-target?url=u')
  })

  it('caps the length of the redirect without breaking characters', async () => {
    const res = await post({ text: '🍲'.repeat(3000), url: 'https://a.test/' + 'x'.repeat(5000) }).expect(303)
    expect(res.headers.location.length).toBeLessThan(10100)
    const text = params(res.headers.location).get('text')!
    expect(text.length).toBeGreaterThan(0)
    expect(text).toBe('🍲'.repeat(Array.from(text).length))
  })

  it('still opens the app when the body is too large or not a form', async () => {
    expect((await post({ text: 'x'.repeat(70_000) }).expect(303)).headers.location).toBe('/share-target')
    const res = await request(app).post('/share-target').set('Content-Type', 'text/plain').send('hi').expect(303)
    expect(res.headers.location).toBe('/share-target')
  })

  it('does not open up CORS elsewhere', async () => {
    const res = await request(app).post('/api/recipes').set('Origin', 'https://somewhere.else').send({})
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  })
})
