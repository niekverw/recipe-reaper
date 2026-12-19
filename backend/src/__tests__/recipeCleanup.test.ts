import { cleanTitle, cleanSourceUrl, cleanDescription, findInstructionLeak } from '../utils/recipeCleanup'

describe('cleanTitle', () => {
  it.each([
    ['The Best Slow-Cooked Bolognese Sauce Recipe', 'The Best Slow-Cooked Bolognese Sauce'],
    ['Semolina Pasta dough recipe', 'Semolina Pasta dough'],
    ['Cookie Recipes', 'Cookie'],
    ['Recipe for Disaster Cake', 'Recipe for Disaster Cake'],
    ['Alfajores Recipe (with Cornstarch)', 'Alfajores Recipe (with Cornstarch)'],
    ['Recipe', 'Recipe'],
    ['NoRecipe', 'NoRecipe'],
  ])('%j -> %j', (i, o) => expect(cleanTitle(i)).toBe(o))
})

describe('cleanSourceUrl', () => {
  it.each([
    ['https://a.com/x?utm_source=w&utm_medium=y', 'https://a.com/x'],
    ['https://a.com/x?id=3&fbclid=abc&gclid=1&mc_cid=2&mc_eid=3', 'https://a.com/x?id=3'],
    ['https://a.com/x?page=2&UTM_Campaign=z#top', 'https://a.com/x?page=2#top'],
    ['https://a.com/x?v=a%20b', 'https://a.com/x?v=a%20b'],
    ['https://a.com/x', 'https://a.com/x'],
  ])('%j', (i, o) => expect(cleanSourceUrl(i)).toBe(o))
})

describe('cleanDescription', () => {
  it('removes only a leading *Description* header line', () => {
    expect(cleanDescription('*Description*\nHello')).toBe('Hello')
    expect(cleanDescription('*description*  \r\nHello')).toBe('Hello')
    expect(cleanDescription('*Background*\nHello')).toBe('*Background*\nHello')
    expect(cleanDescription('Hi *Description* there')).toBe('Hi *Description* there')
  })
})

describe('cleanDescription markup normalization', () => {
  it('normalizes the Gemini sample', () => {
    const input = '*Key Elements for Flavor and Texture*\n- **Meat Combination**: A mix of ground beef chuck, ...\n- **Gelatin-Enriched Stock**: Powdered gelatin bloomed ...'
    expect(cleanDescription(input)).toBe('*Key Elements for Flavor and Texture*\n- *Meat Combination:* A mix of ground beef chuck, ...\n- *Gelatin-Enriched Stock:* Powdered gelatin bloomed ...')
  })
  it.each([
    ['**Lead:** text', '*Lead:* text'],
    ['**Lead**: text', '*Lead:* text'],
    ['*Lead*: text', '*Lead:* text'],
    ['Some **bold** word', 'Some *bold* word'],
    ['* one\n* two', '- one\n- two'],
    ['• one\n• two', '- one\n- two'],
    ['* **Lead**: x', '- *Lead:* x'],
    ['*Header*\nText', '*Header*\nText'],
    ['**Header**\nText', '*Header*\nText'],
    ['- plain\n- items', '- plain\n- items'],
    ['Ratio 3:1 and a*b', 'Ratio 3:1 and a*b'],
  ])('%j -> %j', (i, o) => expect(cleanDescription(i)).toBe(o))
  it('is idempotent', () => {
    const once = cleanDescription('*Notes*\n* **A**: x\n* **B:** y\nSome **bold**.')
    expect(cleanDescription(once)).toBe(once)
  })
})

describe('findInstructionLeak', () => {
  it('flags instruction-like headers but not plain text', () => {
    expect(findInstructionLeak('Nice. *Dressing Preparation:* Whisk.')).toContain('Dressing Preparation')
    expect(findInstructionLeak('A lovely salad.')).toBeNull()
  })
})
