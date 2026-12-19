import http from 'http'
import { AddressInfo } from 'net'
import sharp from 'sharp'
import { promises as fs } from 'fs'
import { join } from 'path'
import { imageService } from '../services/imageService'

describe('downloadAndStoreImageFromUrl', () => {
  let server: http.Server
  let base: string
  const stored: string[] = []

  beforeAll(async () => {
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#f00' } }).png().toBuffer()
    server = http.createServer((req, res) => {
      if (req.url === '/redir') { res.writeHead(307, { Location: '/img.png' }); return res.end() }
      if (!req.headers['user-agent']) { res.writeHead(403); return res.end() }
      res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(png)
    })
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(async () => {
    server.close()
    for (const f of stored) await fs.rm(join(process.cwd(), 'data', 'uploads', f), { force: true })
  })

  it('sends a User-Agent and follows 307 redirects', async () => {
    const r = await imageService.downloadAndStoreImageFromUrl(`${base}/redir`)
    expect(r.url).toMatch(/^\/uploads\/.+\.jpg$/)
    const id = r.filename.replace('.jpg', '')
    stored.push(...['', '_small', '_medium'].flatMap(s => [`${id}${s}.jpg`, `${id}${s}.webp`]))
  })
})
