import { mkdtempSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

// Tests store images in a temporary folder, never in data/uploads
export default function globalSetup() {
  const root = mkdtempSync(join(tmpdir(), 'recipeapp-test-'))
  mkdirSync(join(root, 'uploads'))
  process.env.COMMENT_PHOTOS_DIR = join(root, 'comment-photos')
  process.env.UPLOADS_DIR = join(root, 'uploads')
  process.env.TEST_UPLOADS_ROOT = root
}
