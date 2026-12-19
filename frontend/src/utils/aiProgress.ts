import { useEffect, useState } from 'react'

export type AiProgressKind = 'url' | 'reimport' | 'text' | 'image' | 'enhance'

/** Seconds after which the "backup model" notice is shown. */
export const STILL_WORKING_AFTER_SECONDS = 15
/** Client-side limit; Cloudflare cuts connections at ~100 s. */
export const IMPORT_TIMEOUT_MS = 100_000
export const STILL_WORKING_MESSAGE =
  'Still working — the main AI model is busy, a backup model is being used. This can take up to a minute.'
export const IMPORT_TIMEOUT_MESSAGE = 'The import took too long. Please try again.'

interface Stage { fromSeconds: number; text: string }

const URL_STAGES: Stage[] = [
  { fromSeconds: 0, text: 'Fetching the page…' },
  { fromSeconds: 3, text: 'Reading the recipe…' },
  { fromSeconds: 8, text: 'Formatting the description…' }
]

const STAGES: Record<AiProgressKind, Stage[]> = {
  url: URL_STAGES,
  reimport: URL_STAGES,
  text: [{ fromSeconds: 0, text: 'Reading the recipe…' }],
  image: [
    { fromSeconds: 0, text: 'Uploading photo…' },
    { fromSeconds: 2, text: 'Reading the photo…' }
  ],
  enhance: [{ fromSeconds: 0, text: 'Writing chef’s notes…' }]
}

export function getHost(url: string): string | undefined {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return undefined }
}

export function getProgressTitle(kind: AiProgressKind, host?: string): string {
  switch (kind) {
    case 'url': return 'Importing recipe'
    case 'reimport': return host ? `Re-importing from ${host}` : 'Re-importing recipe'
    case 'text': return 'Parsing text'
    case 'image': return 'Reading photo'
    case 'enhance': return 'Writing chef’s notes'
  }
}

export function getStageText(kind: AiProgressKind, elapsedSeconds: number): string {
  const stages = STAGES[kind]
  let current = stages[0]
  for (const stage of stages) if (elapsedSeconds >= stage.fromSeconds) current = stage
  return current.text
}

export const showBackupNotice = (elapsedSeconds: number): boolean =>
  elapsedSeconds >= STILL_WORKING_AFTER_SECONDS

/** Why an in-flight AI request was aborted by the client. */
export class ImportAbortedError extends Error {
  readonly reason: 'cancelled' | 'timeout'
  constructor(reason: 'cancelled' | 'timeout') {
    super(reason === 'timeout' ? IMPORT_TIMEOUT_MESSAGE : 'Import cancelled')
    this.name = 'ImportAbortedError'
    this.reason = reason
  }
}

/** Whole seconds elapsed since `active` became true (0 when inactive). */
export function useElapsedSeconds(active: boolean): number {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!active) { setElapsed(0); return }
    const start = Date.now()
    setElapsed(0)
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 500)
    return () => clearInterval(timer)
  }, [active])
  return elapsed
}
