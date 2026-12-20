import { useState } from 'react'
import { Lightbox } from '../ui/Lightbox'
import { commentPhotoSrc } from '../../utils/commentPhoto'

/** A comment's photo as a rounded, lazy-loaded thumbnail; a tap opens it full screen. `small` is for the feed's comment lines. */
export function CommentPhoto({ imageUrl, alt, caption, small = false }: { imageUrl: string; alt: string; caption?: string; small?: boolean }) {
  const [open, setOpen] = useState(false)
  const src = commentPhotoSrc(imageUrl)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="View photo" className="mt-1.5 block overflow-hidden rounded-xl bg-stone-100 dark:bg-stone-800">
        <img src={src} alt={alt} loading="lazy" className={small ? 'size-16 object-cover' : 'max-h-64 w-auto max-w-60 object-contain'} />
      </button>
      {open && <Lightbox src={src} alt={alt} caption={caption} onClose={() => setOpen(false)} />}
    </>
  )
}
