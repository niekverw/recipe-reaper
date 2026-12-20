import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import PrivacyPage from '../pages/PrivacyPage'
import App from '../App'

vi.mock('../services/usersApi', () => ({ usersApi: { suggestUsername: vi.fn().mockResolvedValue({ username: 'x' }) } }))

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo

describe('PrivacyPage', () => {
  it('renders signed out with processors, rights and a visible contact placeholder', () => {
    render(<MemoryRouter><PrivacyPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Privacy')
    const text = document.body.textContent ?? ''
    for (const name of ['Google', 'Groq', 'Resend', 'Cloudflare', 'Backblaze']) expect(text).toContain(name)
    for (const word of ['access', 'erased', 'portable', 'object', 'restrict']) expect(text).toContain(word)
    expect(screen.getByRole('link', { name: 'Autoriteit Persoonsgegevens' })).toHaveAttribute('href', expect.stringContaining('autoriteitpersoonsgegevens'))
    expect(within(screen.getByRole('region', { name: /Summoning the Reaper/ })).getByText('[contact email not configured]')).toBeInTheDocument()
    expect(text).toContain('2026-12-20')
  })

  it('is reachable at /privacy without logging in', async () => {
    window.history.pushState({}, '', '/privacy')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: /Privacy: what we store/ })).toBeInTheDocument()
  })
})
