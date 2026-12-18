import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { getNextOffset } from '../hooks/useRecipes'

describe('getNextOffset', () => {
  const page = (n: number, total: number) => ({ recipes: new Array(n).fill(0), total })

  it('returns the loaded count while more remain', () => {
    expect(getNextOffset(page(24, 50), [page(24, 50)])).toBe(24)
    expect(getNextOffset(page(24, 50), [page(24, 50), page(24, 50)])).toBe(48)
  })

  it('stops at the total or on an empty page', () => {
    expect(getNextOffset(page(2, 50), [page(24, 50), page(24, 50), page(2, 50)])).toBeUndefined()
    expect(getNextOffset(page(0, 50), [page(24, 50), page(0, 50)])).toBeUndefined()
  })
})

describe('useDebouncedValue', () => {
  afterEach(() => vi.useRealTimers())

  it('only updates after the delay', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 300), { initialProps: { v: 'a' } })
    rerender({ v: 'ab' })
    act(() => { vi.advanceTimersByTime(299) })
    expect(result.current).toBe('a')
    act(() => { vi.advanceTimersByTime(1) })
    expect(result.current).toBe('ab')
  })
})
