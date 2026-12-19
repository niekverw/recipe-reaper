import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { renderWithProviders } from '../test/renderWithProviders'
import ShoppingListPage from '../pages/ShoppingListPage'
import { NetworkError } from '../offline/errors'
import { apiService } from '../services/api'
import { dbSet, shoppingListKey, wipeAll } from '../offline/db'
import * as outbox from '../offline/outbox'
import * as store from '../offline/shoppingListStore'

const authValue = { user: { id: 'u1', householdId: null }, isLoading: false }
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => authValue }))

const item = (id: string, ingredient: string, isCompleted = false) => ({
  id, userId: 'u1', ingredient, isCompleted, createdAt: '', updatedAt: '', category: 'OTHER',
})

beforeEach(async () => {
  vi.restoreAllMocks()
  await wipeAll()
  outbox.reset()
  store.__resetStoreForTests()
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
})

describe('ShoppingListPage offline', () => {
  it('renders the persisted snapshot with pending badges and queues offline edits', async () => {
    await dbSet(shoppingListKey('u1', null), {
      items: [item('a', 'Apples'), item('b', 'Bread')],
      savedAt: Date.now() - 5 * 60_000,
      ops: [{ opId: 'o1', seq: 1, type: 'toggle', itemId: 'b', payload: { isCompleted: true }, createdAt: 1, attempts: 0 }],
      failed: [],
    })
    vi.spyOn(apiService, 'getShoppingList').mockRejectedValue(new NetworkError())
    const toggle = vi.spyOn(apiService, 'updateShoppingListItem')

    renderWithProviders(<MemoryRouter><ShoppingListPage /></MemoryRouter>)
    await store.activate('u1', null)

    expect(await screen.findByText('Apples')).toBeInTheDocument()
    expect(screen.getByText('Bread')).toBeInTheDocument()
    expect(screen.getByText(/Last synced 5 minutes ago/)).toBeInTheDocument()
    expect(screen.getAllByLabelText('Pending sync')).toHaveLength(1) // only Bread (has a queued toggle)
    expect(screen.queryByText(/Error loading shopping list/)).not.toBeInTheDocument()

    // offline add stays on the page and shows a pending item
    const user = userEvent.setup()
    await user.type(screen.getByPlaceholderText(/Add item/), 'Cheese{enter}')
    expect(await screen.findByText('Cheese')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByLabelText('Pending sync')).toHaveLength(2))
    expect(toggle).not.toHaveBeenCalled() // offline: nothing sent
  })

  it('shows the failed-ops banner with Retry/Discard', async () => {
    await dbSet(shoppingListKey('u1', null), {
      items: [item('a', 'Apples')], savedAt: Date.now(), ops: [],
      failed: [{ opId: 'f1', seq: 1, type: 'toggle', itemId: 'a', payload: {}, createdAt: 1, attempts: 0, error: 'Bad request' }],
    })
    vi.spyOn(apiService, 'getShoppingList').mockRejectedValue(new NetworkError())
    renderWithProviders(<MemoryRouter><ShoppingListPage /></MemoryRouter>)
    await store.activate('u1', null)
    expect(await screen.findByText(/could not be synced/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(screen.queryByText(/could not be synced/)).not.toBeInTheDocument())
  })
})
