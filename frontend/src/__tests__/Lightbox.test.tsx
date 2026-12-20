import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Lightbox } from '../components/ui/Lightbox'
import { RecipeImageSlides } from '../components/recipes/RecipeImageSlides'
import type { RecipeComment } from '../services/api'

function Host({ onOuterCancel, onOuterClick }: { onOuterCancel: () => void; onOuterClick: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <dialog open aria-label="comments" onCancel={onOuterCancel} onClick={onOuterClick}>
      <button onClick={() => setOpen(true)}>View photo</button>
      {open && <Lightbox src="/p.jpg" alt="A photo" onClose={() => setOpen(false)} />}
    </dialog>
  )
}

describe('Lightbox', () => {
  it('Escape closes only the lightbox, not the dialog it is inside', () => {
    const outerCancel = vi.fn()
    render(<Host onOuterCancel={outerCancel} onOuterClick={vi.fn()} />)
    fireEvent.click(screen.getByText('View photo'))
    fireEvent(screen.getByRole('dialog', { name: 'A photo', hidden: true }), new Event('cancel', { cancelable: true }))
    expect(screen.queryByAltText('A photo')).toBeNull()
    expect(outerCancel).not.toHaveBeenCalled()
  })

  it('a backdrop click closes only the lightbox', () => {
    const outerClick = vi.fn()
    render(<Host onOuterCancel={vi.fn()} onOuterClick={outerClick} />)
    fireEvent.click(screen.getByText('View photo'))
    outerClick.mockClear()
    fireEvent.click(screen.getByRole('dialog', { name: 'A photo', hidden: true }))
    expect(screen.queryByAltText('A photo')).toBeNull()
    expect(outerClick).not.toHaveBeenCalled()
  })

  it('gives focus back to the opener on close', async () => {
    const user = userEvent.setup()
    render(<Host onOuterCancel={vi.fn()} onOuterClick={vi.fn()} />)
    const opener = screen.getByText('View photo')
    await user.click(opener)
    expect(screen.getByAltText('A photo')).toBeTruthy()
    opener.blur()
    ;(document.body as HTMLElement).focus()
    fireEvent.click(screen.getByRole('button', { name: 'Close photo', hidden: true }))
    expect(screen.queryByAltText('A photo')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})

const photo = (id: string): RecipeComment => ({ id, username: `u${id}`, body: '', imageUrl: `/api/comments/${id}/image`, createdAt: '2026-01-01', canDelete: false })

describe('RecipeImageSlides', () => {
  it('shows no dots or arrows for a single slide', () => {
    render(<RecipeImageSlides own={null} photos={[photo('a')]} className="relative" />)
    expect(screen.queryByRole('button', { name: /Photo 1 of/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Previous photo' })).toBeNull()
  })

  it('clamps the current slide when slides disappear', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<RecipeImageSlides own={<div>own</div>} photos={[photo('a'), photo('b')]} className="relative" />)
    await user.click(screen.getByRole('button', { name: 'Photo 3 of 3' }))
    expect(screen.getByRole('button', { name: 'Photo 3 of 3' }).getAttribute('aria-current')).toBe('true')
    rerender(<RecipeImageSlides own={<div>own</div>} photos={[photo('a')]} className="relative" />)
    expect(screen.getByRole('button', { name: 'Photo 2 of 2' }).getAttribute('aria-current')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Previous photo' })).toBeTruthy()
  })
})
