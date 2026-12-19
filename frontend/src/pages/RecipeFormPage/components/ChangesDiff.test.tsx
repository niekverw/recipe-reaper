import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import ChangesDiff from './ChangesDiff'
import type { RecipeFormData } from '../types'

const base: RecipeFormData = {
  name: 'Soup', description: 'Tasty soup', ingredients: '1 cup water\n2 eggs', instructions: 'boil', tags: [], language: 'en', visibility: 'friends'
}

describe('ChangesDiff', () => {
  it('renders insertions and deletions', () => {
    const { container } = render(<ChangesDiff open saved={base} current={{ ...base, description: 'Tasty stew', servings: 4 }} />)
    expect(container.querySelector('ins')).toHaveTextContent('stew')
    expect(container.querySelector('del')).toHaveTextContent('soup')
    expect(screen.getByText('Description')).toBeInTheDocument()
    expect(screen.getByText('Servings')).toBeInTheDocument()
    expect(screen.queryByText('Name')).not.toBeInTheDocument()
  })

  it('line-diffs ingredients', () => {
    const { container } = render(<ChangesDiff open saved={base} current={{ ...base, ingredients: '1 cup water\n3 carrots' }} />)
    expect(container.querySelectorAll('ins').length).toBeGreaterThan(0)
    expect(container.querySelectorAll('del').length).toBeGreaterThan(0)
  })

  it('says No changes, and renders nothing when closed', () => {
    const { rerender, container } = render(<ChangesDiff open saved={base} current={base} />)
    expect(screen.getByText('No changes')).toBeInTheDocument()
    rerender(<ChangesDiff open={false} saved={base} current={base} />)
    expect(container).toBeEmptyDOMElement()
  })
})
