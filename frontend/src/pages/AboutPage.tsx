import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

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
    <div className="px-4 py-8 max-w-3xl mx-auto space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-semibold text-gray-900 dark:text-white">About & Tools</h1>
        <p className="text-gray-600 dark:text-gray-400 text-base">
          I made this app because most recipe apps I tried were overloaded with features, lacked user-friendliness (too many clicks just to add a recipe), and struggled with parsing recipe descriptions. I wanted something simple, intuitive, and fun—an app that works the way I want.
        </p>
      </div>

      <section className="rounded-2xl border border-blue-200 bg-white/80 p-6 shadow-sm dark:border-blue-900/40 dark:bg-gray-900/40 backdrop-blur">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">Bookmarklet Shortcut (Any Browser)</h2>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          Add this bookmarklet once and you can send any recipe straight into Recipe Reaper with a single tap. On desktop, drag the button below into your bookmarks bar. On mobile, copy the bookmarklet, create a new bookmark, and paste the code into the URL field.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a
            ref={bookmarkletLinkRef}
            href="#"
            className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-blue-500"
          >
            Reap current page
            <span className="text-[0.65rem] uppercase tracking-wide rounded-full bg-white/20 px-2 py-0.5">
              Bookmarklet
            </span>
          </a>
          <button
            type="button"
            onClick={handleCopyBookmarklet}
            className="inline-flex items-center gap-2 rounded-full border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-600 dark:text-blue-100 dark:hover:bg-blue-900/40"
          >
            {copyState === 'copied' ? 'Copied!' : 'Copy bookmarklet'}
          </button>
        </div>
        <div className="mt-3 w-full rounded-xl border border-dashed border-blue-200 bg-white/70 p-3 text-xs text-gray-700 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-100">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold uppercase tracking-wide text-[0.65rem] text-blue-900 dark:text-blue-100">Bookmarklet code</span>
            <span className="text-[0.65rem] text-gray-500 dark:text-gray-300">Tap to select</span>
          </div>
          <pre
            className="whitespace-pre-wrap break-all font-mono text-[0.7rem]"
            onClick={highlightBookmarkletCode}
          >
            <code id="bookmarklet-code">{bookmarkletHref}</code>
          </pre>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">
          Tip: On desktop, drag the button into your bookmarks bar. On mobile, tap “Copy bookmarklet”, create a new bookmark, and replace its URL with the copied code.
        </p>
      </section>

      <section className="rounded-2xl border border-violet-200 bg-white/80 p-6 shadow-sm dark:border-violet-900/40 dark:bg-gray-900/40 backdrop-blur">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">Install the Chrome Extension</h2>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          Prefer a Chrome toolbar button? The extension adds a “Reap this recipe” button that launches the Add Recipe screen and auto-imports the current tab. Install it in a minute:
        </p>
        <ol className="space-y-3 text-sm text-gray-700 dark:text-gray-200 list-decimal list-inside">
          {steps.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>
        <div className="mt-4 inline-flex flex-wrap gap-3">
          <a
            href="https://github.com/niekverw/recipe-reaper/tree/master/chrome-extension"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-violet-300 px-4 py-2 text-sm font-medium text-violet-700 hover:bg-violet-50 dark:border-violet-700 dark:text-violet-200 dark:hover:bg-violet-900/40"
          >
            View extension folder
          </a>
          <a
            href="/extensions/chrome-extension.zip"
            download
            className="inline-flex items-center gap-2 rounded-full border border-violet-500 bg-violet-50 px-4 py-2 text-sm font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-400 dark:bg-violet-900/40 dark:text-violet-100"
          >
            Download chrome-extension zip
          </a>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white/90 p-6 shadow-sm dark:border-gray-700 dark:bg-gray-900/60 backdrop-blur">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">Contribute on GitHub</h2>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          Recipe Reaper is fully open-source. Browse the code, file issues, and send pull requests.
        </p>
        <a
          href="https://github.com/niekverw/recipe-reaper/tree/master"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-full bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900"
        >
          Visit GitHub repository
        </a>
      </section>

      <div className="text-center">
        <Link
          to="/"
          className="text-sm font-medium text-violet-600 hover:text-violet-800 dark:text-violet-300 dark:hover:text-violet-100"
        >
          ← Back to recipes
        </Link>
      </div>
    </div>
  )
}

export default AboutPage