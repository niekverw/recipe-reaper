import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import TextWithHeaders from '../components/TextWithHeaders'

describe('TextWithHeaders', () => {
  it('renders the Gemini sample as one header, one list, inline bold lead-ins', () => {
    const { container } = render(
      <TextWithHeaders
        text={`*Key Elements for Flavor and Texture*\n- **Meat Combination**: A mix of ground beef chuck, ...\n- **Gelatin-Enriched Stock**: Powdered gelatin bloomed ...`}
      />
    )
    expect(container.querySelectorAll('ul')).toHaveLength(1)
    const items = container.querySelectorAll('li')
    expect(items).toHaveLength(2)
    expect(items[0].querySelector('strong')?.textContent).toBe('Meat Combination:')
    expect(items[0].textContent).toBe('Meat Combination: A mix of ground beef chuck, ...')
    expect(container.querySelectorAll('strong.block')).toHaveLength(1)
    expect(container.textContent).not.toContain('*')
  })
  it('renders a line-start lead-in inline, not as a block header', () => {
    const { container } = render(<TextWithHeaders text="*Tip:* use less salt" />)
    expect(container.querySelectorAll('strong.block')).toHaveLength(0)
    expect(container.querySelector('p strong')?.textContent).toBe('Tip:')
  })
})
