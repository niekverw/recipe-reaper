import { rmSync } from 'fs'

export default function globalTeardown() {
  const root = process.env.TEST_UPLOADS_ROOT
  if (root) rmSync(root, { recursive: true, force: true })
}
