import { promises as fs } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { imageService } from './imageService'

// Comment photos live OUTSIDE the public uploads folder and are only served through GET /api/comments/:id/image.
// Tests point COMMENT_PHOTOS_DIR at a temporary folder.
export const getCommentPhotosDir = (): string => process.env.COMMENT_PHOTOS_DIR || join(process.cwd(), 'data', 'comment-photos')

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Only ids this service generated map to a path, so nothing can point outside the folder. */
export const commentPhotoPath = (imageId: string): string | null =>
  ID_PATTERN.test(imageId) ? join(getCommentPhotosDir(), `${imageId}.jpg`) : null

export const commentPhotoService = {
  /** Processes and stores the photo; returns its id. Throws when the file is not a usable image. */
  async store(buffer: Buffer, originalName?: string): Promise<string> {
    const jpeg = await imageService.processCommentPhoto(buffer, originalName)
    await fs.mkdir(getCommentPhotosDir(), { recursive: true })
    const id = randomUUID()
    await fs.writeFile(commentPhotoPath(id)!, jpeg)
    return id
  },

  /** Removes the files; missing files are fine. */
  async remove(imageIds: (string | null | undefined)[]): Promise<void> {
    await Promise.all(imageIds.map(async id => {
      const path = id ? commentPhotoPath(id) : null
      if (path) await fs.unlink(path).catch(() => undefined)
    }))
  }
}
