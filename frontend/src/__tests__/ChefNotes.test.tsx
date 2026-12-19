import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { describe, it, expect, afterEach } from 'vitest'
import ChefNotes, { tipRow, variationRow, substitutionRow, troubleshootingRow } from '../components/ChefNotes'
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
    expect(screen.getByText('Milk → oat milk:').tagName).toBe('STRONG')
    expect(screen.getByText('Thai:').tagName).toBe('STRONG')
    expect(screen.getByText('Sauce splits:').tagName).toBe('STRONG')
    expect(screen.getByText('Make ahead:').tagName).toBe('STRONG')
    expect(container.querySelector('.rounded-full')).toBeNull()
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
    expect(screen.getByText('Dry:')).toBeInTheDocument()
    expect(screen.getByText(/Generated/)).toBeInTheDocument()
  })

  it('shows a message for invalid JSON', () => {
    render(<ChefNotes raw="nope" />)
    expect(screen.getByText(/format is invalid/)).toBeInTheDocument()
  })

  it('normalizes legacy troubleshooting strings', () => {
    expect(normalizeChefNotes({ troubleshooting: ['A: b'] })!.troubleshooting).toEqual([{ problem: 'A', fix: 'b' }])
  })

  describe('row parsing', () => {
    it('splits key tips on a bold lead-in, plain otherwise', () => {
      expect(tipRow('*Sear:* hard')).toEqual({ lead: 'Sear:', text: 'hard' })
      expect(tipRow('Just salt it')).toEqual({ text: 'Just salt it' })
    })

    it('splits variation names only when short', () => {
      expect(variationRow('Thai: add red curry paste')).toEqual({ lead: 'Thai:', text: 'add red curry paste' })
      expect(variationRow('Miso butter: swap: half')).toEqual({ lead: 'Miso butter:', text: 'swap: half' })
      const long = 'Use one two three four five six seven: then something'
      expect(variationRow(long)).toEqual({ text: long })
      expect(variationRow('No colon here')).toEqual({ text: 'No colon here' })
      expect(variationRow('Ratio 1:2 works')).toEqual({ text: 'Ratio 1:2 works' })
    })

    it('formats substitutions with a capitalized ingredient', () => {
      expect(substitutionRow({ ingredient: 'bacon', swap: '4 ounces diced pancetta', effect: 'Less smoky.' }))
        .toEqual({ lead: 'Bacon → 4 ounces diced pancetta:', text: 'Less smoky.' })
      expect(substitutionRow({ ingredient: 'milk', swap: 'oat milk', effect: '' }))
        .toEqual({ lead: 'Milk → oat milk', text: '' })
    })

    it('formats troubleshooting problems as leads', () => {
      expect(troubleshootingRow({ problem: 'Sauce splits', fix: 'Whisk.' })).toEqual({ lead: 'Sauce splits:', text: 'Whisk.' })
      expect(troubleshootingRow({ problem: 'Why is it dry?', fix: 'Add stock.' })).toEqual({ lead: 'Why is it dry?', text: 'Add stock.' })
      expect(troubleshootingRow({ problem: 'Too salty.', fix: 'Add acid.' })).toEqual({ lead: 'Too salty:', text: 'Add acid.' })
    })
  })

  describe('row parsing', () => {
    it('key tips keep the lead-in, else plain', () => {
      expect(tipRow('*Sear:* 6 minutes.')).toEqual({ lead: 'Sear:', text: '6 minutes.' })
      expect(tipRow('Salt early.')).toEqual({ text: 'Salt early.' })
    })

    it('variations split on the first ": " only for short names', () => {
      expect(variationRow('Miso butter: swap half the cheese: really')).toEqual({ lead: 'Miso butter:', text: 'swap half the cheese: really' })
      expect(variationRow('One two three four five six: ok')).toEqual({ lead: 'One two three four five six:', text: 'ok' })
      expect(variationRow('One two three four five six seven: ok')).toEqual({ text: 'One two three four five six seven: ok' })
      expect(variationRow('Add peas at the end.')).toEqual({ text: 'Add peas at the end.' })
      expect(variationRow('Ratio 1:2 works')).toEqual({ text: 'Ratio 1:2 works' })
    })

    it('substitutions capitalize and join with an arrow', () => {
      expect(substitutionRow({ ingredient: 'bacon', swap: '4 ounces diced pancetta', effect: 'Less smoke.' }))
        .toEqual({ lead: 'Bacon → 4 ounces diced pancetta:', text: 'Less smoke.' })
      expect(substitutionRow({ ingredient: 'bacon', swap: 'pancetta', effect: '' })).toEqual({ lead: 'Bacon → pancetta', text: '' })
    })

    it('troubleshooting uses the problem as lead', () => {
      expect(troubleshootingRow({ problem: 'Sauce split.', fix: 'Whisk.' })).toEqual({ lead: 'Sauce split:', text: 'Whisk.' })
      expect(troubleshootingRow({ problem: 'Too thin?', fix: 'Reduce.' })).toEqual({ lead: 'Too thin?', text: 'Reduce.' })
    })
  })
})
