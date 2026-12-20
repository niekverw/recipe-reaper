import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { Lightbox } from '../ui/Lightbox'
import { nameSuffix } from '../../utils/displayNameSuffix'
import { commentPhotoSrc } from '../../utils/commentPhoto'
import type { RecipeComment } from '../../services/api'

const ARROW = 'absolute top-1/2 z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-stone-950/55 text-white opacity-0 transition-opacity hover:bg-stone-950/75 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-70 motion-reduce:transition-none'

/**
 * The recipe page image as slides: the recipe's own picture first (`own`, already styled like before), then the comment photos
 * (newest first), each with a small "@user" caption. Arrows, swipe (CSS scroll-snap), arrow keys and dots; a tap on a comment
 * photo opens the lightbox. `photos` must not be empty.
 */
export function RecipeImageSlides({ own, photos, className }: { own: ReactNode | null; photos: RecipeComment[]; className: string }) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [lightbox, setLightbox] = useState<RecipeComment | null>(null)
  const count = photos.length + (own ? 1 : 0)
  // Slides can disappear (a photo comment is deleted): never point past the last one
  const current = Math.min(index, Math.max(count - 1, 0))
  useEffect(() => {
    if (index !== current) {
      setIndex(current)
      const el = track.current
      el?.scrollTo?.({ left: current * el.clientWidth })
    }
  }, [index, current])

  const go = (i: number) => {
    const el = track.current
    const next = Math.min(Math.max(i, 0), count - 1)
    setIndex(next)
    el?.scrollTo?.({ left: next * el.clientWidth, behavior: 'smooth' })
  }
  const onScroll = () => {
    const el = track.current
    if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth))
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1) }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1) }
  }

  return (
    <div className={`group ${className}`}>
      <div
        ref={track}
        tabIndex={0}
        role="group"
        aria-roledescription="carousel"
        aria-label="Photos"
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        className="absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-600 [&::-webkit-scrollbar]:hidden"
      >
        {own && <div className="relative h-full w-full shrink-0 snap-center">{own}</div>}
        {photos.map(p => (
          <div key={p.id} className="relative h-full w-full shrink-0 snap-center">
            <button type="button" onClick={() => setLightbox(p)} aria-label={`View photo by @${p.username}`} className="absolute inset-0">
              <img src={commentPhotoSrc(p.imageUrl!)} alt={`Photo by @${p.username}`} loading="lazy" className="size-full object-cover" />
            </button>
            <span className="pointer-events-none absolute left-2 top-2 max-w-[70%] truncate rounded-full bg-stone-950/55 px-2 py-0.5 text-xs text-white">
              @{p.username}{nameSuffix(p.username, p.displayName)}
            </span>
          </div>
        ))}
      </div>
      {count > 1 && current > 0 && (
        <button type="button" aria-label="Previous photo" onClick={() => go(current - 1)} className={`${ARROW} left-2`}>
          <ChevronLeftIcon aria-hidden="true" className="size-5" />
        </button>
      )}
      {count > 1 && current < count - 1 && (
        <button type="button" aria-label="Next photo" onClick={() => go(current + 1)} className={`${ARROW} right-2`}>
          <ChevronRightIcon aria-hidden="true" className="size-5" />
        </button>
      )}
      {count > 1 && <div className="pointer-events-none absolute inset-x-0 bottom-1 z-10 flex justify-center">
        {Array.from({ length: count }, (_, i) => (
          <button key={i} type="button" aria-label={`Photo ${i + 1} of ${count}`} aria-current={i === current || undefined} onClick={() => go(i)} className="pointer-events-auto p-1.5">
            <span className={`block size-2 rounded-full ${i === current ? 'bg-white' : 'bg-white/50'} shadow-[0_0_2px_rgb(0_0_0/0.5)]`} />
          </button>
        ))}
      </div>}
      {lightbox && (
        <Lightbox src={commentPhotoSrc(lightbox.imageUrl!)} alt={`Photo by @${lightbox.username}`}
          caption={`@${lightbox.username}${nameSuffix(lightbox.username, lightbox.displayName)}`} onClose={() => setLightbox(null)} />
      )}
    </div>
  )
}
