// Tiny static server with SPA fallback for the offline e2e spec.
// (`vite preview` proxies /uploads to the real backend, which we don't want in tests.)
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const [root, port] = [path.resolve(process.argv[2]), Number(process.argv[3])]
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain',
}

http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = path.join(root, pathname)
  const inRoot = file.startsWith(root)
  const isFile = inRoot && fs.existsSync(file) && fs.statSync(file).isFile()
  const noFallback = pathname.startsWith('/uploads/') || pathname.startsWith('/api/')
  if (!isFile) {
    if (noFallback) { res.writeHead(404).end('not found'); return }
    file = path.join(root, 'index.html')
  }
  res.writeHead(200, {
    'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-cache',
  })
  fs.createReadStream(file).pipe(res)
}).listen(port, () => console.log(`serving ${root} on ${port}`))
