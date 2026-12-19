import { useCallback, useRef, useState } from 'react'

/** Tracks which actions are in flight by key, so a button can't be submitted twice. */
export function useBusy() {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const active = useRef(new Set<string>())

  const run = useCallback(async (key: string, action: () => Promise<unknown>) => {
    if (active.current.has(key)) return
    active.current.add(key)
    setBusy(new Set(active.current))
    try {
      await action()
    } finally {
      active.current.delete(key)
      setBusy(new Set(active.current))
    }
  }, [])

  return { isBusy: (key: string) => busy.has(key), run }
}
