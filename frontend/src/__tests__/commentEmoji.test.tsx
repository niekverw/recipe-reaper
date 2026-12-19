import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { COMMENT_EMOJI, CommentText, commentLength, insertEmoji, parseCommentText, type CommentPart } from '../components/recipes/commentEmoji'

const kinds = (text: string) => parseCommentText(text).map(p => (typeof p === 'string' ? p : p.kind))

describe('parseCommentText', () => {
  it('maps the seven emoji, in the picker order', () => {
    expect(COMMENT_EMOJI.map(e => e.name)).toEqual(['Smile', 'So good I died', 'Tasty', 'Spicy', "Chef's kiss", 'Needs salt', 'Did not survive'])
    expect(kinds(COMMENT_EMOJI.map(e => e.char).join(' '))).toEqual(['smile', ' ', 'dead', ' ', 'yum', ' ', 'fire', ' ', 'kiss', ' ', 'salt', ' ', 'rip'])
  })

  it('matches the coffin with and without the variation selector, and shows 😊 and 😀 as smile', () => {
    expect(kinds('\u26B0 \u26B0\uFE0F')).toEqual(['rip', ' ', 'rip'])
    expect(kinds('\u{1F60A}\u{1F600}')).toEqual(['smile', 'smile'])
  })

  it('keeps the original text of a match so it can be copied again', () => {
    expect(parseCommentText('a \u26B0 b')[1]).toEqual({ kind: 'rip', source: '\u26B0' })
  })

  it('leaves other emoji alone', () => {
    expect(parseCommentText('\u{1F355} \u{1F602}')).toEqual(['\u{1F355} \u{1F602}'])
  })

  it('does not split joined sequences or skin tones', () => {
    expect(parseCommentText('\u{1F90C}\u{1F3FD}')).toEqual(['\u{1F90C}\u{1F3FD}'])
    expect(parseCommentText('\u2764\uFE0F\u200D\u{1F525}')).toEqual(['\u2764\uFE0F\u200D\u{1F525}'])
    expect(parseCommentText('\u{1F468}\u200D\u{1F373}\u200D\u{1F525}')).toHaveLength(1)
    expect(parseCommentText('\u{1F642}\u200D\u2195\uFE0F')).toHaveLength(1)
    expect(parseCommentText('\u{1F525}\u20E3')).toHaveLength(1)
    expect(parseCommentText('\u26B0\uFE0E')).toHaveLength(1)
  })

  it.each([
    [':)', ['smile']],
    [':-)', ['smile']],
    ['nice :)', ['nice ', 'smile']],
    ['great:) ', null],
    ['yes! :)', ['yes! ', 'smile']],
    ['thanks :).', ['thanks ', 'smile', '.']],
    [':) :-)', ['smile', ' ', 'smile']],
    ['(:)', null],
    ['a:)b', null],
    ['x:)', null],
    ['8:)', null],
    [':))', null],
    ['http://example.com/a:)', null],
    ['www.a.com/:) ', null],
    ['f(a:)', null],
    ['a :)b', null],
  ] as Array<[string, CommentPart[] | null]>)('text smiley %j', (text, expected) => {
    expect(kinds(text)).toEqual(expected ?? [text])
  })

  it('handles line ends', () => {
    expect(kinds('good\n:)\nbye')).toEqual(['good\n', 'smile', '\nbye'])
  })
})

describe('CommentText', () => {
  it('draws the emoji as named images and keeps the text', () => {
    render(<p>{'<b>hi</b> '}<CommentText text={'nice \u{1F480} :)'} /></p>)
    expect(screen.getByRole('img', { name: 'So good I died' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Smile' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Smile' }).querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('keeps the original characters in the text for copying', () => {
    const { container } = render(<p><CommentText text={'x \u{1F9C2}'} /></p>)
    expect(container.textContent).toBe('x \u{1F9C2}\u{1F9C2}'.replace('\u{1F9C2}\u{1F9C2}', '\u{1F9C2}'))
  })

  it('renders HTML in a comment as text', () => {
    const { container } = render(<p><CommentText text={'<img src=x onerror=alert(1)><b>b</b> \u{1F525}'} /></p>)
    expect(container.querySelector('img, b')).toBeNull()
    expect(container.textContent).toContain('<img src=x onerror=alert(1)><b>b</b>')
    expect(screen.getByRole('img', { name: 'Spicy' })).toBeInTheDocument()
  })

  it('makes one to three emoji bigger only where allowed', () => {
    const { rerender } = render(<p><CommentText text={'\u{1F525} \u{1F525}'} allowLarge /></p>)
    for (const img of screen.getAllByRole('img')) expect(img).toHaveClass('size-8')
    rerender(<p><CommentText text={'\u{1F525} \u{1F525}'} /></p>)
    for (const img of screen.getAllByRole('img')) expect(img).not.toHaveClass('size-8')
    rerender(<p><CommentText text={'\u{1F525}\u{1F525}\u{1F525}\u{1F525}'} allowLarge /></p>)
    for (const img of screen.getAllByRole('img')) expect(img).not.toHaveClass('size-8')
    rerender(<p><CommentText text={'ok \u{1F525}'} allowLarge /></p>)
    expect(screen.getByRole('img')).not.toHaveClass('size-8')
  })
})

describe('insertEmoji', () => {
  const E = '\u{1F525}'
  it('puts it in an empty box with a space after it', () => {
    expect(insertEmoji('', 0, 0, E)).toEqual({ text: E + ' ', caret: 3 })
  })
  it('adds a space before it after a word, and one after it before a word', () => {
    expect(insertEmoji('hot soup', 3, 3, E)).toEqual({ text: `hot ${E} soup`, caret: 3 + 1 + 2 })
  })
  it('does not double spaces', () => {
    expect(insertEmoji('a  b', 2, 2, E)?.text).toBe(`a ${E} b`)
  })
  it('replaces the selection', () => {
    const r = insertEmoji('abc def', 4, 7, E)!
    expect(r.text).toBe(`abc ${E} `)
    expect(r.caret).toBe(r.text.length)
  })
  it('puts no space before closing punctuation', () => {
    expect(insertEmoji('wow!', 3, 3, E)?.text).toBe(`wow ${E}!`)
  })
  it('counts code points like the server and refuses to pass 1000', () => {
    expect(commentLength(E.repeat(3))).toBe(3)
    const full = 'a'.repeat(998)
    // space + emoji fit, the trailing space does not
    expect(insertEmoji(full, 998, 998, E)?.text).toBe(`${full} ${E}`)
    expect(insertEmoji('a'.repeat(999), 999, 999, E)).toBeNull()
    expect(commentLength(insertEmoji(E.repeat(990), 990, 990, E)!.text)).toBeLessThanOrEqual(1000)
  })
})
