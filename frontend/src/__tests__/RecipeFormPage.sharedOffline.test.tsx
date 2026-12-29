import { screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { OfflineProvider } from '../contexts/OfflineContext'
import { apiService } from '../services/api'
import RecipeFormPage from '../pages/RecipeFormPage'

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, household: null }) }))

const LINK = 'https://example.com/soup'

const openShared = (online: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  renderWithProviders(
    <OfflineProvider>
      <MemoryRouter initialEntries={[{ pathname: '/add-recipe', state: { importUrl: LINK, importType: 'url' } }]}>
        <RecipeFormPage />
      </MemoryRouter>
    </OfflineProvider>
  )
}

describe('opening the form with a shared link', () => {
  beforeEach(() => {
    vi.spyOn(apiService, 'getAllTags').mockResolvedValue([])
    vi.spyOn(apiService, 'scrapeRecipeFromUrl').mockRejectedValue(new Error('nope'))
  })
  afterEach(() => vi.restoreAllMocks())

  it('imports it right away when online', async () => {
    openShared(true)
    await waitFor(() => expect(apiService.scrapeRecipeFromUrl).toHaveBeenCalled())
  })

  it('only fills it in when offline', async () => {
    openShared(false)
    expect(await screen.findByDisplayValue(LINK)).toBeInTheDocument()
    expect(screen.getByText(/Saving and importing need a connection/)).toBeInTheDocument()
    expect(apiService.scrapeRecipeFromUrl).not.toHaveBeenCalled()
  })
})
