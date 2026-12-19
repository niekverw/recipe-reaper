import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { describe, it, expect, afterEach } from 'vitest'
import ChefNotes from '../components/ChefNotes'
import { normalizeChefNotes } from '../utils/chefNotes'

const v2 = {
  v: 2,
  keyTips: ['*Sear:* 6 minutes skin-side down.'],
  substitutions: [{ ingredient: 'milk', swap: 'oat milk', effect: 'Less rich.' }],
  variations: ['Thai: add red curry paste'],
  troubleshooting: [{ problem: 'Sauce splits', fix: 'Whisk off the heat.' }],
  makeAhead: 'Chop the day before.',
  storage: 'Fridge for 3 days.',
  serving: ['Steamed rice'],
  background: '',
  generatedAt: '2026-03-04T12:00:00Z'
}

describe('ChefNotes', () => {
  afterEach(cleanup)

  it('shows key tips with bold lead-in, collapsible sections, and hides empty ones', () => {
    const { container } = render(<ChefNotes raw={JSON.stringify(v2)} />)
    expect(screen.getByText('Key tips')).toBeInTheDocument()
    expect(screen.getByText('Sear:').tagName).toBe('STRONG')
    const titles = Array.from(container.querySelectorAll('summary')).map((s) => s.textContent)
    expect(titles).toEqual(['Substitutions', 'Variations & fusion', 'Troubleshooting', 'Make ahead & storage', 'Serving'])
    expect(container.querySelectorAll('details[open]')).toHaveLength(0)
    expect(screen.queryByText('Background')).not.toBeInTheDocument()
    expect(screen.getByText('milk → oat milk')).toBeInTheDocument()
    expect(screen.getByText('Less rich.')).toBeInTheDocument()
    expect(screen.getByText('Sauce splits').tagName).toBe('STRONG')
    expect(screen.getByText(/Generated/)).toBeInTheDocument()
  })

  it('expand all / collapse all toggles every section and stays in sync with manual toggles', async () => {
    const { container } = render(<ChefNotes raw={JSON.stringify(v2)} />)
    const toggle = screen.getByRole('button', { name: 'Expand all' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const details = () => Array.from(container.querySelectorAll('details'))

    fireEvent.click(toggle)
    expect(details().every((d) => d.open)).toBe(true)
    expect(screen.getByRole('button', { name: 'Collapse all' })).toHaveAttribute('aria-expanded', 'true')

    // Manually closing one section flips the label back.
    fireEvent.click(screen.getByText('Serving'))
    await waitFor(() => expect(details().some((d) => !d.open)).toBe(true))
    expect(screen.getByRole('button', { name: 'Expand all' })).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }))
    expect(details().every((d) => d.open)).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }))
    expect(details().some((d) => d.open)).toBe(false)
  })

  it('hides the toggle when there are fewer than two collapsible sections', () => {
    const single = { ...v2, substitutions: [], variations: [], troubleshooting: [], makeAhead: '', storage: '', serving: ['Rice'] }
    render(<ChefNotes raw={JSON.stringify(single)} />)
    expect(screen.queryByRole('button', { name: /all/ })).not.toBeInTheDocument()
  })

  it('renders legacy notes via the normalizer, using updatedAt as the date', () => {
    const legacy = { cookingTips: ['Tip'], traditionalNotes: 'Old', modernVariations: [], troubleshooting: ['Dry: add stock'], servingSuggestions: [], storageNotes: '' }
    render(<ChefNotes raw={JSON.stringify(legacy)} updatedAt="2025-01-02T00:00:00Z" />)
    expect(screen.getByText('Tip')).toBeInTheDocument()
    expect(screen.getByText('Background')).toBeInTheDocument()
    expect(screen.getByText('Dry')).toBeInTheDocument()
    expect(screen.getByText(/Generated/)).toBeInTheDocument()
  })

  it('shows a message for invalid JSON', () => {
    render(<ChefNotes raw="nope" />)
    expect(screen.getByText(/format is invalid/)).toBeInTheDocument()
  })

  it('normalizes legacy troubleshooting strings', () => {
    expect(normalizeChefNotes({ troubleshooting: ['A: b'] })!.troubleshooting).toEqual([{ problem: 'A', fix: 'b' }])
  })
})
