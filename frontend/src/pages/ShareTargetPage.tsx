import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

const isHttpUrl = (value: string) => /^https?:\/\/\S+$/i.test(value)

/** First http(s) link in a piece of shared text, without the punctuation that follows it. */
function findUrl(text: string): string | null {
  let url = /https?:\/\/[^\s<>"]+/i.exec(text)?.[0]
  if (!url) return null
  url = url.replace(/[.,;:!?'\]}]+$/, '')
  // "(see https://x.test/a)": drop the closing bracket, but keep the one in ".../Soup_(food)"
  while (url.endsWith(')') && url.split(')').length > url.split('(').length) {
    url = url.slice(0, -1).replace(/[.,;:!?]+$/, '')
  }
  return url
}

/** What to import from the shared fields. Android usually puts the link in `text`. */
function importStateFor(params: URLSearchParams) {
  const url = params.get('url')?.trim() ?? ''
  const text = params.get('text')?.trim() ?? ''
  const title = params.get('title')?.trim() ?? ''

  const link = isHttpUrl(url) ? url : findUrl(url) ?? findUrl(text) ?? findUrl(title)
  if (link) return { importUrl: link, importType: 'url' }
  const rest = text || url
  return rest ? { importText: rest, importType: 'text' } : undefined
}

export default function ShareTargetPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  useEffect(() => {
    // replace: going back from the form must not land here and import again
    navigate('/add-recipe', { replace: true, state: importStateFor(searchParams) })
  }, [navigate, searchParams])

  return (
    <div className="min-h-dvh flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent-500 mx-auto mb-4"></div>
        <p className="text-stone-600 dark:text-stone-400">Processing shared content...</p>
      </div>
    </div>
  )
}
