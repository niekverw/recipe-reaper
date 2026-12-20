import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonClass } from '../components/ui/Button'
import PrivacyLink from '../components/auth/PrivacyLink'

const steps = [
  'Download or copy the contents of the chrome-extension folder from GitHub.',
  'Open chrome://extensions in Chrome and enable Developer Mode.',
  'Click “Load unpacked” and select the chrome-extension folder.',
  'Pin the “Reap this recipe” extension and click it whenever you want to send the current page into Recipe Reaper.'
]

const bookmarkletHref = "javascript:(function(){const target='https://recipereaper.app/add-recipe?url='+encodeURIComponent(window.location.href);window.open(target,'_blank');})();"

function AboutPage() {
  const bookmarkletLinkRef = useRef<HTMLAnchorElement | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')

  useEffect(() => {
    if (bookmarkletLinkRef.current) {
      bookmarkletLinkRef.current.setAttribute('href', bookmarkletHref)
    }
  }, [])

  const handleCopyBookmarklet = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(bookmarkletHref)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = bookmarkletHref
        textarea.style.position = 'fixed'
        textarea.style.top = '-9999px'
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setCopyState('copied')
      setTimeout(() => setCopyState('idle'), 3000)
    } catch (err) {
      console.error('Failed to copy bookmarklet', err)
      setCopyState('error')
      setTimeout(() => setCopyState('idle'), 3000)
    }
  }

  const highlightBookmarkletCode = () => {
    if (typeof window === 'undefined') return
    const node = document.getElementById('bookmarklet-code')
    if (!node) return
    const selection = window.getSelection()
    if (!selection) return
    const range = document.createRange()
    range.selectNodeContents(node)
    selection.removeAllRanges()
    selection.addRange(range)
  }

  return (
    <div className="px-4 pt-5 sm:pt-8 pb-8 max-w-3xl mx-auto space-y-6">
      <div className="space-y-2 border-b border-stone-200 pb-5 dark:border-stone-800">
        <h1 className="text-title text-stone-900 dark:text-stone-50">About & Tools</h1>
        <p className="text-stone-600 dark:text-stone-400 text-base">
          I made this app because most recipe apps I tried were overloaded with features, lacked user-friendliness (too many clicks just to add a recipe), and struggled with parsing recipe descriptions. I wanted something simple, intuitive, and fun—an app that works the way I want.
        </p>
      </div>

      <section className="rounded-xl border border-stone-200 bg-surface p-5 sm:p-6 dark:border-stone-800">
        <h2 className="text-heading text-stone-900 dark:text-stone-50 mb-2">Bookmarklet Shortcut (Any Browser)</h2>
        <p className="text-sm text-stone-600 dark:text-stone-300 mb-4">
          Add this bookmarklet once and you can send any recipe straight into Recipe Reaper with a single tap. On desktop, drag the button below into your bookmarks bar. On mobile, copy the bookmarklet, create a new bookmark, and paste the code into the URL field.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a
            ref={bookmarkletLinkRef}
            href="#"
            className={buttonClass({ variant: 'primary' })}
          >
            Reap current page
            <span className="text-[0.65rem] uppercase tracking-wide rounded bg-white/15 px-1.5 py-0.5 dark:bg-stone-900/10">
              Bookmarklet
            </span>
          </a>
          <button
            type="button"
            onClick={handleCopyBookmarklet}
            className={buttonClass({ variant: 'ghost', size: 'sm' })}
          >
            {copyState === 'copied' ? 'Copied!' : 'Copy bookmarklet'}
          </button>
        </div>
        <div className="mt-3 w-full rounded-lg bg-stone-900/[0.04] p-3 text-xs text-stone-700 dark:bg-white/[0.05] dark:text-stone-200">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold uppercase tracking-wide text-[0.65rem] text-stone-600 dark:text-stone-300">Bookmarklet code</span>
            <span className="text-[0.65rem] text-stone-500 dark:text-stone-300">Tap to select</span>
          </div>
          <pre
            className="whitespace-pre-wrap break-all font-mono text-[0.7rem]"
            onClick={highlightBookmarkletCode}
          >
            <code id="bookmarklet-code">{bookmarkletHref}</code>
          </pre>
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-3">
          Tip: On desktop, drag the button into your bookmarks bar. On mobile, tap “Copy bookmarklet”, create a new bookmark, and replace its URL with the copied code.
        </p>
      </section>

      <section className="rounded-xl border border-stone-200 bg-surface p-5 sm:p-6 dark:border-stone-800">
        <h2 className="text-heading text-stone-900 dark:text-stone-50 mb-2">Install the Chrome Extension</h2>
        <p className="text-sm text-stone-600 dark:text-stone-300 mb-4">
          Prefer a Chrome toolbar button? The extension adds a “Reap this recipe” button that launches the Add Recipe screen and auto-imports the current tab. Install it in a minute:
        </p>
        <ol className="space-y-3 text-sm text-stone-700 dark:text-stone-200 list-decimal list-inside">
          {steps.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>
        <div className="mt-4 inline-flex flex-wrap gap-3">
          <a
            href="https://github.com/niekverw/recipe-reaper/tree/master/chrome-extension"
            target="_blank"
            rel="noreferrer"
            className={buttonClass({ variant: 'secondary' })}
          >
            View extension folder
          </a>
          <a
            href="/extensions/chrome-extension.zip"
            download
            className={buttonClass({ variant: 'primary' })}
          >
            Download chrome-extension zip
          </a>
        </div>
      </section>

      <section className="rounded-xl border border-stone-200 bg-surface p-5 sm:p-6 dark:border-stone-800">
        <h2 className="text-heading text-stone-900 dark:text-stone-50 mb-2">Contribute on GitHub</h2>
        <p className="text-sm text-stone-600 dark:text-stone-300 mb-4">
          Recipe Reaper is fully open-source. Browse the code, file issues, and send pull requests.
        </p>
        <a
          href="https://github.com/niekverw/recipe-reaper/tree/master"
          target="_blank"
          rel="noreferrer"
          className={buttonClass({ variant: 'primary' })}
        >
          Visit GitHub repository
        </a>
      </section>

      <div className="text-center">
        <Link
          to="/"
          className="text-sm font-medium text-accent-700 underline decoration-accent-300 underline-offset-4 hover:decoration-accent-600 dark:text-accent-300 dark:decoration-accent-700"
        >
          ← Back to recipes
        </Link>
        <PrivacyLink className="mt-3" />
      </div>
    </div>
  )
}

export default AboutPage