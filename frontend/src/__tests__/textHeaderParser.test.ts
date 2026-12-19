import { describe, it, expect } from 'vitest'
import { TextHeaderParser } from '../utils/textHeaderParser'

describe('TextHeaderParser.isPureHeader', () => {
  it.each([
    ['*Header*', true],
    ['*Mixing the Granola', true],
    ['*Prepare Stock and Tomatoes: Adjust oven rack to middle position.', false],
    ['*Lead-in:* body', false],
    ['Plain', false],
  ])('%j -> %s', (input, expected) => expect(TextHeaderParser.isPureHeader(input)).toBe(expected))
})

const SAMPLE = `*Key Elements for Flavor and Texture*
- **Meat Combination**: A mix of ground beef chuck, ...
- **Gelatin-Enriched Stock**: Powdered gelatin bloomed ...`

describe('TextHeaderParser.parseText', () => {
  it('makes only whole-line *Header* a header; bullets become one list with lead-ins intact', () => {
    const segs = TextHeaderParser.parseText(SAMPLE)
    expect(segs).toEqual([
      { type: 'header', content: 'Key Elements for Flavor and Texture' },
      {
        type: 'list',
        items: ['**Meat Combination**: A mix of ground beef chuck, ...', '**Gelatin-Enriched Stock**: Powdered gelatin bloomed ...'],
        content: expect.any(String),
      },
    ])
  })
  it.each(['*Lead:* text', '**Lead**: text', '**Lead:** text'])('%j at line start is not a header', (line) => {
    const segs = TextHeaderParser.parseText(line)
    expect(segs.map((s) => s.type)).toEqual(['text'])
  })
  it('still treats **Header** / * Header * whole lines as headers', () => {
    expect(TextHeaderParser.parseText('**Notes**\nBody')[0]).toEqual({ type: 'header', content: 'Notes' })
    expect(TextHeaderParser.parseText('* Notes *\nBody')[0]).toEqual({ type: 'header', content: 'Notes' })
  })
  it('groups • bullets and separates paragraphs', () => {
    const segs = TextHeaderParser.parseText('Intro\n\n• a\n• b\n\nOutro')
    expect(segs.map((s) => s.type)).toEqual(['text', 'list', 'text'])
  })
})

describe('TextHeaderParser.parseInline', () => {
  it.each([
    ['*Lead:* text', [{ text: 'Lead:', bold: true }, { text: ' text', bold: false }]],
    ['**Lead**: text', [{ text: 'Lead:', bold: true }, { text: ' text', bold: false }]],
    ['**Lead:** text', [{ text: 'Lead:', bold: true }, { text: ' text', bold: false }]],
    ['a **b** and *c* d', [{ text: 'a ', bold: false }, { text: 'b', bold: true }, { text: ' and ', bold: false }, { text: 'c', bold: true }, { text: ' d', bold: false }]],
    ['stray * star and a*b', [{ text: 'stray  star and a*b', bold: false }]],
  ])('%j', (input, expected) => expect(TextHeaderParser.parseInline(input)).toEqual(expected))
  it('never leaves asterisks for the Gemini sample', () => {
    const joined = TextHeaderParser.parseText(SAMPLE)
      .flatMap((s) => (s.type === 'list' ? s.items : s.type === 'text' ? [s.content] : []))
      .flatMap((l) => TextHeaderParser.parseInline(l))
      .map((x) => x.text)
      .join('')
    expect(joined).not.toContain('*')
  })
})

describe('TextHeaderParser.parseText paragraphs', () => {
  it('keeps consecutive paragraphs in one text segment so paragraph spacing renders', () => {
    const segs = TextHeaderParser.parseText('First para.\n\nSecond para.\n\n*Notes*\nA note.')
    expect(segs[0]).toEqual({ type: 'text', content: 'First para.\n\nSecond para.' })
    expect(segs[1]).toEqual({ type: 'header', content: 'Notes' })
  })
})
