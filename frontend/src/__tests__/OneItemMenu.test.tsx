import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TrashIcon } from '@heroicons/react/24/outline'
import { vi, describe, it, expect } from 'vitest'
import { OneItemMenu } from '../components/ui/OneItemMenu'

const setup = (onSelect = vi.fn(), onOuterKey = vi.fn()) => {
  render(
    <div onKeyDown={onOuterKey}>
      <OneItemMenu label="Comment actions" itemLabel="Delete" itemIcon={TrashIcon} onSelect={onSelect} />
      <button>outside</button>
    </div>
  )
  return { onSelect, onOuterKey }
}

describe('OneItemMenu', () => {
  it('opens on tap, focuses its item and runs it, then closes', async () => {
    const { onSelect } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Comment actions' }))
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('Escape closes only the menu (a dialog around it stays) and returns focus to the button', async () => {
    const { onOuterKey } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Comment actions' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Comment actions' })).toHaveFocus()
    expect(onOuterKey).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }))
  })

  it('closes when you tap outside', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Comment actions' }))
    await userEvent.click(screen.getByRole('button', { name: 'outside' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
