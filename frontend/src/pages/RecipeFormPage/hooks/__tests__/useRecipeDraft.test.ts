import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useRecipeDraft, DRAFT_KEY, readDraft } from '../useRecipeDraft'
import type { RecipeFormData } from '../../types'

const blank: RecipeFormData = { name: '', description: '', ingredients: '', instructions: '', tags: [], language: 'en', visibility: 'friends' }
const filled: RecipeFormData = { ...blank, name: 'Soup' }

describe('useRecipeDraft', () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers() })
  afterEach(() => vi.useRealTimers())

  it('saves dirty form debounced by 500ms', () => {
    renderHook(() => useRecipeDraft({ enabled: true, formData: filled, isDirty: true }))
    act(() => { vi.advanceTimersByTime(400) })
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
    act(() => { vi.advanceTimersByTime(150) })
    expect(readDraft()?.name).toBe('Soup')
  })

  it('does not save when disabled or clean', () => {
    renderHook(() => useRecipeDraft({ enabled: false, formData: filled, isDirty: true }))
    renderHook(() => useRecipeDraft({ enabled: true, formData: blank, isDirty: false }))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
  })

  it('offers an existing draft, restore returns it, discard clears it', () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(filled))
    const { result } = renderHook(() => useRecipeDraft({ enabled: true, formData: blank, isDirty: false }))
    expect(result.current.pendingDraft?.name).toBe('Soup')
    let restored: RecipeFormData | null = null
    act(() => { restored = result.current.restoreDraft() })
    expect(restored!.name).toBe('Soup')
    expect(result.current.pendingDraft).toBeNull()

    const second = renderHook(() => useRecipeDraft({ enabled: true, formData: blank, isDirty: false }))
    act(() => second.result.current.discardDraft())
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
  })

  it('a draft saved before visibility existed comes back as Friends', () => {
    const { visibility: _omit, ...old } = filled
    localStorage.setItem(DRAFT_KEY, JSON.stringify(old))
    expect(readDraft()?.visibility).toBe('friends')
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...old, visibility: 'public' }))
    expect(readDraft()?.visibility).toBe('public')
  })

  it('does not offer a draft when disabled (copy/import flows)', () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(filled))
    const { result } = renderHook(() => useRecipeDraft({ enabled: false, formData: blank, isDirty: false }))
    expect(result.current.pendingDraft).toBeNull()
  })
})
