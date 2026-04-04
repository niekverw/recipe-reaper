import { BOOKMARKLET_HREF } from '../constants/bookmarklet'
import { CSSProperties, MutableRefObject } from 'react'

interface BookmarkletTipProps {
  isSmallScreen: boolean
  isBookmarkTipOpen: boolean
  bookmarkTooltipStyle?: CSSProperties
  bookmarkCopyState: 'idle' | 'copied' | 'error'
  onToggle: () => void
  onCopy: () => Promise<void>
  bookmarkTipRef: MutableRefObject<HTMLDivElement | null>
  bookmarkButtonRef: MutableRefObject<HTMLButtonElement | null>
}

const BookmarkletTip = ({
  isSmallScreen,
  isBookmarkTipOpen,
  bookmarkTooltipStyle,
  bookmarkCopyState,
  onToggle,
  onCopy,
  bookmarkTipRef,
  bookmarkButtonRef
}: BookmarkletTipProps) => (
  <span className="inline-block ml-2 relative align-middle" ref={bookmarkTipRef}>
    <button
      type="button"
      ref={bookmarkButtonRef}
      onClick={onToggle}
      aria-expanded={isBookmarkTipOpen}
      aria-haspopup="dialog"
      className="p-1 rounded-full text-blue-800 dark:text-blue-100 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      title="How to use the bookmarklet"
    >
      <span className="sr-only">How to bookmark import shortcut</span>
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12A9 9 0 113 12a9 9 0 0118 0z" />
      </svg>
    </button>
    {isBookmarkTipOpen && (
      <div
        role="dialog"
        aria-label="Bookmark instructions"
        className={`${isSmallScreen
          ? 'fixed left-1/2 -translate-x-1/2 px-4 w-[calc(100vw-2rem)] max-w-sm'
          : 'absolute right-0 mt-2 w-72'} z-20 max-w-[90vw] rounded-lg border border-blue-200 bg-white p-3 text-sm shadow-lg dark:border-blue-700 dark:bg-blue-950`}
        style={bookmarkTooltipStyle}
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-900 dark:text-blue-100 mb-1">Quick tip</p>
        <p className="text-xs text-blue-800 dark:text-blue-100 mb-2">
          Add a bookmarklet so this page opens pre-filled with the recipe you're viewing.
        </p>
        <label className="text-[0.65rem] font-semibold text-blue-900 dark:text-blue-100 mb-1 block" htmlFor="bookmarklet-snippet">
          Bookmarklet code
        </label>
        <textarea
          id="bookmarklet-snippet"
          readOnly
          value={BOOKMARKLET_HREF}
          className="w-full rounded-md border border-blue-100 bg-blue-50/60 p-2 text-[0.65rem] font-mono text-blue-900 dark:border-blue-700 dark:bg-blue-900/40 dark:text-blue-100 break-all"
          rows={3}
          onFocus={(e) => e.target.select()}
        />
        <button
          type="button"
          onClick={onCopy}
          className="mt-2 w-full rounded-md bg-blue-600 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-70"
        >
          {bookmarkCopyState === 'copied' ? 'Copied!' : 'Copy bookmarklet'}
        </button>
        {bookmarkCopyState === 'error' && (
          <p className="mt-1 text-[0.65rem] text-red-600 dark:text-red-400">
            Copy failed. Manually select the code above and copy it.
          </p>
        )}
        <div className="mt-3 border-t border-blue-100 pt-3 dark:border-blue-700">
          <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-blue-900 dark:text-blue-100 mb-1">
            Steps to Install Bookmarklet
          </p>
          <ol className="list-decimal list-inside space-y-1 text-[0.7rem] text-blue-900 dark:text-blue-100">
                          <li>Tap "Copy bookmarklet" above.</li>
                          <li>Open your browser menu and choose "Add Bookmark" (or "Add to Home Screen").</li>
            <li>Edit the saved bookmark, paste the copied code into the URL field, and save.</li>
            <li>Use that bookmark whenever you want to send the current recipe here.</li>
          </ol>
        </div>
        {!isSmallScreen && (
          <div className="mt-3 border-t border-blue-100 pt-3 dark:border-blue-700">
            <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-blue-900 dark:text-blue-100 mb-1">
              Desktop quick add
            </p>
            <p className="text-[0.7rem] text-blue-900 dark:text-blue-100">
              Drag the{' '}
              <a
                href={BOOKMARKLET_HREF}
                className="underline decoration-dashed underline-offset-2"
              >
                Reap Recipe bookmarklet
              </a>{' '}
              to your bookmarks bar. When you are on a recipe, click it to jump here with the URL pre-filled (may not work on all browsers like Safari).
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onToggle}
          className="mt-3 w-full rounded-md border border-blue-200/60 px-2 py-1 text-xs font-semibold text-blue-900 hover:bg-blue-50 dark:border-blue-600 dark:text-blue-100 dark:hover:bg-blue-800"
        >
          Close
        </button>
      </div>
    )}
  </span>
)

export default BookmarkletTip
