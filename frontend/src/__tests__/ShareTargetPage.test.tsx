import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import ShareTargetPage from '../pages/ShareTargetPage'

function AddRecipe() {
  return <div data-testid="state">{JSON.stringify(useLocation().state)}</div>
}

function share(params: Record<string, string>) {
  render(
    <MemoryRouter initialEntries={[`/share-target?${new URLSearchParams(params)}`]}>
      <Routes>
        <Route path="/share-target" element={<ShareTargetPage />} />
        <Route path="/add-recipe" element={<AddRecipe />} />
      </Routes>
    </MemoryRouter>
  )
  return JSON.parse(screen.getByTestId('state').textContent!)
}

const url = (importUrl: string) => ({ importUrl, importType: 'url' })
const text = (importText: string) => ({ importText, importType: 'text' })

describe('ShareTargetPage', () => {
  it('imports the url field', () => {
    expect(share({ url: 'https://a.test/soup', text: 'Soup' })).toEqual(url('https://a.test/soup'))
  })

  it.each([
    ['https://a.test/soup', 'https://a.test/soup'],
    ['Look at this: https://a.test/soup?x=1&y=2.', 'https://a.test/soup?x=1&y=2'],
    ['Soup\nhttp://a.test/soup\nenjoy', 'http://a.test/soup'],
    ['(see https://a.test/soup)', 'https://a.test/soup'],
    ['https://a.test/Soup_(food)', 'https://a.test/Soup_(food)'],
  ])('finds the link in text %j', (shared, expected) => {
    expect(share({ text: shared })).toEqual(url(expected))
  })

  it('finds a link that was shared as the title', () => {
    expect(share({ title: 'https://a.test/soup' })).toEqual(url('https://a.test/soup'))
  })

  it('imports text without a link as text', () => {
    expect(share({ title: 'Soup', text: '2 onions\n1 l stock' })).toEqual(text('2 onions\n1 l stock'))
  })

  it('does not treat another scheme as a link', () => {
    expect(share({ url: 'javascript:alert(1)' })).toEqual(text('javascript:alert(1)'))
  })

  it('opens an empty form when nothing was shared', () => {
    expect(share({})).toBeNull()
  })
})
