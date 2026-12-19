import { useEffect, useState } from 'react'

const rtf = typeof Intl !== 'undefined' && 'RelativeTimeFormat' in Intl
  ? new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  : null

/** "just now", "5 minutes ago", "yesterday"... */
export function formatRelativeTime(ts: number, now: number = Date.now()): string {
  const seconds = Math.round((now - ts) / 1000)
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return rtf ? rtf.format(-minutes, 'minute') : `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return rtf ? rtf.format(-hours, 'hour') : `${hours} h ago`
  const days = Math.round(hours / 24)
  return rtf ? rtf.format(-days, 'day') : `${days} d ago`
}

/** Re-renders every `intervalMs` so relative times stay fresh. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
