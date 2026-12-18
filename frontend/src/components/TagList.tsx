import { memo } from 'react'
import { TAG_CHIP, TAG_CHIP_MORE, TAG_CHIP_TONE } from './chipStyles'

export interface TagListProps {
  tags: string[]
  /** Max tags shown from `sm` up; the rest collapse into "+N". */
  maxDisplay?: number
  /** Max tags shown below `sm` (defaults to maxDisplay). */
  maxDisplayMobile?: number
  onTagClick?: (tag: string) => void
  className?: string
}

/**
 * Single-row tag chips (never wraps). Long names truncate; overflow collapses into "+N".
 */
export const TagList = memo(function TagList({
  tags,
  maxDisplay,
  maxDisplayMobile = maxDisplay,
  onTagClick,
  className = ''
}: TagListProps) {
  if (!tags || tags.length === 0) {
    return null
  }

  const desktopMax = maxDisplay ?? tags.length
  const mobileMax = maxDisplayMobile ?? tags.length
  const shown = tags.slice(0, Math.max(desktopMax, mobileMax))
  const moreDesktop = Math.max(0, tags.length - desktopMax)
  const moreMobile = Math.max(0, tags.length - mobileMax)

  const handleClick = (e: React.MouseEvent, tag: string) => {
    if (onTagClick) {
      e.preventDefault()
      e.stopPropagation()
      onTagClick(tag)
    }
  }

  const more = TAG_CHIP_MORE

  return (
    <div className={`flex flex-nowrap items-center gap-1 overflow-hidden ${className}`}>
      {shown.map((tag, i) => (
        <button
          key={tag}
          onClick={(e) => handleClick(e, tag)}
          type="button"
          disabled={!onTagClick}
          title={tag}
          className={`${TAG_CHIP} ${i >= mobileMax ? 'max-sm:hidden' : ''} ${i >= desktopMax ? 'sm:hidden' : ''} relative z-10 shrink max-w-[10rem] ${TAG_CHIP_TONE} transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${
            onTagClick
              ? "cursor-pointer before:absolute before:-inset-x-0.5 before:-inset-y-2 before:content-[''] hover:bg-gray-200 dark:hover:bg-gray-600"
              : 'cursor-default'
          }`}
        >
          <span className="truncate">{tag}</span>
        </button>
      ))}
      {moreMobile === moreDesktop ? (
        moreDesktop > 0 && <span className={`${TAG_CHIP} ${more}`}>+{moreDesktop}</span>
      ) : (
        <>
          {moreMobile > 0 && <span className={`${TAG_CHIP} ${more} sm:hidden`}>+{moreMobile}</span>}
          {moreDesktop > 0 && <span className={`${TAG_CHIP} ${more} max-sm:hidden`}>+{moreDesktop}</span>}
        </>
      )}
    </div>
  )
})
