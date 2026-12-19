import { useCallback, useEffect, useRef, useState } from 'react'
import type { RecipeFormData } from '../types'

export const DRAFT_KEY = 'recipe-draft:new'
export const DRAFT_DEBOUNCE_MS = 500

export function readDraft(): RecipeFormData | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // A draft saved before visibility existed has none: the form's default is Friends
    return parsed && typeof parsed === 'object' ? ({ ...parsed, visibility: parsed.visibility ?? 'friends' } as RecipeFormData) : null
  } catch {
    return null
  }
}

export function writeDraft(data: RecipeFormData) {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)) } catch { /* storage full/unavailable */ }
}

export function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
}

interface Options {
  /** Only true for brand-new recipes that were not prefilled (no copy/import/share-target). */
  enabled: boolean
  formData: RecipeFormData
  isDirty: boolean
}

/**
 * Persists the new-recipe form to localStorage (debounced) and exposes a previously
 * saved draft so the page can offer to restore it.
 */
export function useRecipeDraft({ enabled, formData, isDirty }: Options) {
  const [pendingDraft, setPendingDraft] = useState<RecipeFormData | null>(() => (enabled ? readDraft() : null))
  const draftChecked = useRef(enabled)

  // `enabled` can flip after mount (location.state is available at first render, so this is rare)
  useEffect(() => {
    if (enabled && !draftChecked.current) {
      draftChecked.current = true
      setPendingDraft(readDraft())
    }
  }, [enabled])

  useEffect(() => {
    // While the restore banner is showing, don't overwrite the stored draft.
    if (!enabled || !isDirty || pendingDraft) return
    const t = setTimeout(() => writeDraft(formData), DRAFT_DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [enabled, isDirty, pendingDraft, formData])

  /** Returns the draft and hides the banner (caller applies it to the form). */
  const restoreDraft = useCallback(() => {
    const draft = pendingDraft
    setPendingDraft(null)
    return draft
  }, [pendingDraft])

  const discardDraft = useCallback(() => {
    clearDraft()
    setPendingDraft(null)
  }, [])

  return { pendingDraft, restoreDraft, discardDraft, clearDraft }
}
