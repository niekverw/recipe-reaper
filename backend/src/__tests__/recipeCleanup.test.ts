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

describe('findInstructionLeak', () => {
  it('flags instruction-like headers but not plain text', () => {
    expect(findInstructionLeak('Nice. *Dressing Preparation:* Whisk.')).toContain('Dressing Preparation')
    expect(findInstructionLeak('A lovely salad.')).toBeNull()
  })
})
