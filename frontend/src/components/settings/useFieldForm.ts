import { useRef, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../ui/Toast'

/**
 * State shared by the single-field setting forms (name, email): value, error, saving, focus.
 * `commit` runs the API call, refreshes the user, toasts, and returns true on success.
 */
export function useFieldForm(initial: string, fallbackError: string) {
  const { refreshUser } = useAuth()
  const { toast } = useToast()
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const fail = (message: string, focus: { current: HTMLElement | null } = inputRef) => {
    setError(message)
    focus.current?.focus()
  }

  const commit = async (action: () => Promise<unknown>, successMessage: string, focusFor?: (message: string) => { current: HTMLElement | null }) => {
    setSaving(true)
    setError(null)
    try {
      await action()
      await refreshUser()
      toast({ variant: 'success', message: successMessage })
      return true
    } catch (err) {
      setSaving(false)
      const message = err instanceof Error ? err.message : fallbackError
      fail(message, focusFor?.(message))
      return false
    }
  }

  return { value, setValue, error, setError, saving, inputRef, fail, commit }
}
