import { useCallback, useEffect, useState } from 'react'
import { usersApi, type UsernameAvailability } from '../services/usersApi'
import { validateUsernameFormat } from '../utils/validation'
import { useDebouncedValue } from './useDebouncedValue'

const CHECK_DELAY_MS = 400

type Check = { name: string; result: UsernameAvailability } | { name: string; error: string }
export type StatusTone = 'ok' | 'bad' | 'muted'
export interface UsernameStatus { text: string; tone: StatusTone }

export const statusToneClass = (tone: StatusTone | undefined) =>
  tone === 'ok' ? 'text-green-700 dark:text-green-400'
    : tone === 'bad' ? 'text-red-700 dark:text-red-400'
    : 'text-stone-500 dark:text-stone-400'

/**
 * Debounced live availability check of a (normalized) username. Names that are empty, the
 * caller's `current` name or badly formatted are not sent to the server.
 */
export function useUsernameAvailability(name: string, current = '') {
  const debounced = useDebouncedValue(name, CHECK_DELAY_MS)
  const [check, setCheck] = useState<Check | null>(null)
  const [nonce, setNonce] = useState(0)

  // The cleanup flag drops responses for names that are no longer current.
  useEffect(() => {
    if (!debounced || debounced === current || validateUsernameFormat(debounced)) return
    let stale = false
    usersApi.checkUsername(debounced).then(
      result => { if (!stale) setCheck({ name: debounced, result }) },
      err => { if (!stale) setCheck({ name: debounced, error: err instanceof Error ? err.message : 'Could not check that username' }) }
    )
    return () => { stale = true }
  }, [debounced, current, nonce])

  /** Force a fresh check, e.g. after a save failed because the name was taken meanwhile. */
  const recheck = useCallback(() => { setCheck(null); setNonce(n => n + 1) }, [])

  const settled = check !== null && check.name === name
  const result = settled && 'result' in check ? check.result : null
  const checkError = settled && 'error' in check ? check.error : null
  const formatError = name ? validateUsernameFormat(name) : null

  let status: UsernameStatus
  if (!name) status = { text: 'Enter a username', tone: 'muted' }
  else if (name === current) status = { text: 'This is your current username', tone: 'muted' }
  else if (formatError) status = { text: formatError, tone: 'bad' }
  else if (result) status = result.available ? { text: 'Available', tone: 'ok' } : { text: result.reason || 'Not available', tone: 'bad' }
  else if (checkError) status = { text: checkError, tone: 'bad' }
  else status = { text: 'Checking...', tone: 'muted' }

  return { status, available: result?.available === true, recheck }
}
