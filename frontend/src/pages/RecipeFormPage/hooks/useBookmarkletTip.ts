import { CSSProperties, MutableRefObject, useEffect, useRef, useState } from 'react'

interface BookmarkletTipState {
  isBookmarkTipOpen: boolean
  setIsBookmarkTipOpen: (open: boolean) => void
  bookmarkCopyState: 'idle' | 'copied' | 'error'
  setBookmarkCopyState: (state: 'idle' | 'copied' | 'error') => void
  bookmarkTipRef: MutableRefObject<HTMLDivElement | null>
  bookmarkButtonRef: MutableRefObject<HTMLButtonElement | null>
  bookmarkTooltipStyle?: CSSProperties
  isSmallScreen: boolean
}

export const useBookmarkletTip = (): BookmarkletTipState => {
  const bookmarkTipRef = useRef<HTMLDivElement | null>(null)
  const bookmarkButtonRef = useRef<HTMLButtonElement | null>(null)
  const [isBookmarkTipOpen, setIsBookmarkTipOpen] = useState(false)
  const [bookmarkCopyState, setBookmarkCopyState] = useState<'idle' | 'copied' | 'error'>('idle')
  const [bookmarkTipPosition, setBookmarkTipPosition] = useState<{ top: number; left: number } | null>(null)
  const [isSmallScreen, setIsSmallScreen] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(max-width: 639px)').matches
  })

  useEffect(() => {
    if (!isBookmarkTipOpen) return

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (bookmarkTipRef.current && !bookmarkTipRef.current.contains(event.target as Node)) {
        setIsBookmarkTipOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [isBookmarkTipOpen])

  useEffect(() => {
    if (!isBookmarkTipOpen) {
      setBookmarkCopyState('idle')
    }
  }, [isBookmarkTipOpen])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const mediaQuery = window.matchMedia('(max-width: 639px)')

    const handleChange = (event: MediaQueryListEvent | MediaQueryList) => {
      setIsSmallScreen(event.matches)
    }

    handleChange(mediaQuery)

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange)
      return () => mediaQuery.removeEventListener('change', handleChange)
    }

    mediaQuery.addListener(handleChange)
    return () => mediaQuery.removeListener(handleChange)
  }, [])

  useEffect(() => {
    if (!isBookmarkTipOpen || !isSmallScreen) return

    const updatePosition = () => {
      if (!bookmarkButtonRef.current) return
      const rect = bookmarkButtonRef.current.getBoundingClientRect()
      setBookmarkTipPosition({
        top: rect.bottom + 12,
        left: rect.left + rect.width / 2
      })
    }

    updatePosition()

    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)

    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [isBookmarkTipOpen, isSmallScreen])

  const bookmarkTooltipStyle: CSSProperties | undefined = isSmallScreen && bookmarkTipPosition
    ? { top: bookmarkTipPosition.top }
    : undefined

  return {
    isBookmarkTipOpen,
    setIsBookmarkTipOpen,
    bookmarkCopyState,
    setBookmarkCopyState,
    bookmarkTipRef,
    bookmarkButtonRef,
    bookmarkTooltipStyle,
    isSmallScreen
  }
}
