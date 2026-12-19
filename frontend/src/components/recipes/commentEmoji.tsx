import type { ReactNode } from 'react'

/**
 * Custom comment emoji. Comments are stored as ordinary text with the standard Unicode emoji (no server change);
 * on display these seven are drawn as inline SVG instead. Drawings: ink is currentColor, the accent is the app's
 * accent colour (accent-600 light, accent-400 dark).
 */

export type EmojiKind = 'smile' | 'dead' | 'yum' | 'fire' | 'kiss' | 'salt' | 'rip'

/** Order = order of the picker row */
export const COMMENT_EMOJI: ReadonlyArray<{ kind: EmojiKind; char: string; name: string }> = [
  { kind: 'smile', char: '\u{1F642}', name: 'Smile' },
  { kind: 'dead', char: '\u{1F480}', name: 'So good I died' },
  { kind: 'yum', char: '\u{1F60B}', name: 'Tasty' },
  { kind: 'fire', char: '\u{1F525}', name: 'Spicy' },
  { kind: 'kiss', char: '\u{1F90C}', name: "Chef's kiss" },
  { kind: 'salt', char: '\u{1F9C2}', name: 'Needs salt' },
  { kind: 'rip', char: '\u26B0\uFE0F', name: 'Did not survive' },
]

/** Same limit as the server (commentModel COMMENT_MAX_LENGTH), counted in code points like the server does */
export const COMMENT_MAX_LENGTH = 1000
export const commentLength = (text: string) => [...text].length

const ACCENT = 'var(--emoji-accent,#ad4e2a)'

const DRAWINGS: Record<EmojiKind, ReactNode> = {
  smile: (
    <>
      <path d="M24 4.5C13 4.5 5.5 12 5.5 21.5c0 4 1 6.4 2.6 8.5 1.3 1.7 3.4 2.2 5.4 2.5v6c0 2.5 1.5 4.5 4 4.5h13c2.5 0 4-2 4-4.5v-6c2-.3 4.1-.8 5.4-2.5 1.6-2.1 2.6-4.5 2.6-8.5C42.5 12 35 4.5 24 4.5Z" />
      <circle cx="16.5" cy="19.5" r="3" fill="currentColor" stroke="none" />
      <circle cx="31.5" cy="19.5" r="3" fill="currentColor" stroke="none" />
      <path d="M17 28.5c1.5 4.2 3.9 6 7 6s5.5-1.8 7-6" />
    </>
  ),
  dead: (
    <>
      <path d="M24 4.5C13 4.5 5.5 12 5.5 21.5c0 4 1 6.4 2.6 8.5 1.3 1.7 3.4 2.2 5.4 2.5v6c0 2.5 1.5 4.5 4 4.5h13c2.5 0 4-2 4-4.5v-6c2-.3 4.1-.8 5.4-2.5 1.6-2.1 2.6-4.5 2.6-8.5C42.5 12 35 4.5 24 4.5Z" />
      <g stroke={ACCENT} strokeWidth="3.4">
        <path d="M12.8 16l7 7M19.8 16l-7 7M28.2 16l7 7M35.2 16l-7 7" />
      </g>
      <path d="M24 25.5l-2 3.8c1 .5 1.6.2 2-.5.4.7 1 1 2 .5Z" fill="currentColor" strokeWidth="1.2" />
      <path d="M17.5 35h13" />
      <path d="M21 33v4M24 33v4M27 33v4" strokeWidth="2" />
    </>
  ),
  yum: (
    <>
      <path d="M24 4.5C13 4.5 5.5 12 5.5 21.5c0 4 1 6.4 2.6 8.5 1.3 1.7 3.4 2.2 5.4 2.5v6c0 2.5 1.5 4.5 4 4.5h13c2.5 0 4-2 4-4.5v-6c2-.3 4.1-.8 5.4-2.5 1.6-2.1 2.6-4.5 2.6-8.5C42.5 12 35 4.5 24 4.5Z" />
      <path d="M12.5 21c1.3-3.6 6.7-3.6 8 0M27.5 21c1.3-3.6 6.7-3.6 8 0" />
      <path d="M15 29.5c5.5 2.3 12.5 2.3 18 0" />
      <path d="M24.5 31.2v5a3.7 3.7 0 0 0 7.4 0v-5.9" fill={ACCENT} />
    </>
  ),
  fire: (
    <>
      <path d="M25.5 3c1 7-4.5 9.5-7.5 14-1-1.8-1.5-3.5-1.5-5.5C11 16 7.5 21.5 7.5 28.5 7.5 38 14.5 45 24 45s16.5-7 16.5-16.5c0-5-2-8.5-4.5-11.5-.3 2.5-1.2 4.2-3 5.5C33.5 14 31 7 25.5 3Z" stroke={ACCENT} />
      <circle cx="18" cy="29" r="3" fill="currentColor" stroke="none" />
      <circle cx="30" cy="29" r="3" fill="currentColor" stroke="none" />
      <path d="M17.5 37h13" />
      <path d="M21.5 35v4M26.5 35v4" strokeWidth="2" />
    </>
  ),
  kiss: (
    <>
      <path d="M11.5 20.5C6 20.5 3 17 3 13s3.2-7 7.2-7c.8 0 1.5.1 2.2.3C14.3 3.6 18.7 2 24 2s9.7 1.6 11.6 4.3c.7-.2 1.4-.3 2.2-.3C41.8 6 45 9 45 13s-3 7.5-8.5 7.5" />
      <path d="M11.5 20.5c8-2.3 17-2.3 25 0" />
      <path d="M11.5 20.5c-.8 4-.6 6-1.5 8.2-.5 1.8 1 4.3 4.5 4.8V40c0 2.8 1.5 5 4 5h11c2.5 0 4-2.2 4-5v-6.5c3.5-.5 5-3 4.5-4.8-.9-2.2-.7-4.2-1.5-8.2" />
      <path d="M15.5 27c1 1.9 4.5 1.9 5.5 0M27 27c1 1.9 4.5 1.9 5.5 0" />
      <path d="M23 33.5c2.8 0 2.8 2.8 0 2.8 2.8 0 2.8 2.8 0 2.8" strokeWidth="2.2" />
      <path d="M41 44.5c-3.5-2.4-5-4.2-5-6.2 0-2.7 3.5-3.5 5-.9 1.5-2.6 5-1.8 5 .9 0 2-1.5 3.8-5 6.2Z" fill={ACCENT} stroke="none" />
    </>
  ),
  salt: (
    <>
      <g transform="rotate(-38 25 21)">
        <path d="M16 14.5h18l2.5 23c.2 2-1.3 3.5-3.3 3.5H16.8c-2 0-3.5-1.5-3.3-3.5Z" />
        <path d="M16 14.5c0-6 3.5-9.5 9-9.5s9 3.5 9 9.5Z" />
        <path d="M21.5 10.2v.1M25 8.7v.1M28.5 10.2v.1" strokeWidth="2.6" />
        <circle cx="21" cy="26" r="2.2" fill="currentColor" stroke="none" />
        <circle cx="29" cy="26" r="2.2" fill="currentColor" stroke="none" />
        <path d="M20.5 33.5h9" />
      </g>
      <path d="M5 25v.1M10 30v.1M4.5 33.5v.1M9.5 38.5v.1M4.5 42.5v.1" stroke={ACCENT} strokeWidth="3.4" />
    </>
  ),
  rip: (
    <>
      <path d="M17.5 3h13L39 15.5 31.5 45h-15L9 15.5Z" />
      <circle cx="19.8" cy="18" r="2.5" fill="currentColor" stroke="none" />
      <circle cx="28.2" cy="18" r="2.5" fill="currentColor" stroke="none" />
      <path d="M20 25.5h8" />
      <path d="M24 30.5v9M20.5 33.5h7" stroke={ACCENT} />
    </>
  ),
}

// What each Unicode emoji shows as. 😊 and 😀 also show as smile; the variation selector is optional.
const KIND_OF: Record<string, EmojiKind> = {
  '\u{1F642}': 'smile', '\u{1F60A}': 'smile', '\u{1F600}': 'smile', '\u{1F480}': 'dead', '\u{1F60B}': 'yum',
  '\u{1F525}': 'fire', '\u{1F90C}': 'kiss', '\u{1F9C2}': 'salt', '\u26B0': 'rip',
}
const NAME_OF = Object.fromEntries(COMMENT_EMOJI.map(e => [e.kind, e.name])) as Record<EmojiKind, string>

// An emoji character (optional variation selector) or a text smiley
const TOKEN = /[\u{1F642}\u{1F60A}\u{1F600}\u{1F480}\u{1F60B}\u{1F525}\u{1F90C}\u{1F9C2}\u26B0]\uFE0F?|:-?\)/gu
// Part of a longer emoji sequence when it follows: joiner, skin tone, text variation, keycap
const CONTINUES = /^(?:\u200D|[\u{1F3FB}-\u{1F3FF}]|\uFE0E|\u20E3)/u
const SMILEY_BEFORE = /[\s.,;!?"'\u201C\u2018\u2026]/
const SMILEY_AFTER = /[\s.,;!?"'\u201D\u2019\u2026]/

export type CommentPart = string | { kind: EmojiKind; source: string }

/** Splits comment text into plain text and emoji. Joined sequences (ZWJ, skin tones) and other emoji stay as text. */
export function parseCommentText(text: string): CommentPart[] {
  const parts: CommentPart[] = []
  let last = 0
  for (const m of text.matchAll(TOKEN)) {
    const start = m.index
    const end = start + m[0].length
    const source = m[0]
    let kind: EmojiKind | undefined
    if (source.startsWith(':')) {
      const before = text[start - 1]
      const after = text[end]
      const token = text.slice(text.slice(0, start).search(/\S*$/), end + text.slice(end).search(/\s|$/))
      const inUrl = /:\/\/|www\./i.test(token)
      if ((before === undefined || SMILEY_BEFORE.test(before)) && (after === undefined || SMILEY_AFTER.test(after)) && !inUrl) kind = 'smile'
    } else if (text[start - 1] !== '\u200D' && !CONTINUES.test(text.slice(end))) {
      kind = KIND_OF[source.replace('\uFE0F', '')]
    }
    if (!kind) continue
    if (start > last) parts.push(text.slice(last, start))
    parts.push({ kind, source })
    last = end
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

interface CommentEmojiProps {
  kind: EmojiKind
  /** The original text; read out again when the text is copied */
  source?: string
  large?: boolean
}

const BASE = '[--emoji-accent:var(--color-accent-600)] dark:[--emoji-accent:var(--color-accent-400)] relative inline-block shrink-0 '

/** One drawing. In text it is about 1.35em and sits on the line without making it taller. */
export function CommentEmoji({ kind, source, large = false }: CommentEmojiProps) {
  return (
    <span
      role="img"
      aria-label={NAME_OF[kind]}
      className={BASE + (large ? 'size-8 align-middle' : 'size-[1.35em] align-[-0.3em] -my-[0.2em]')}
    >
      <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="block size-full">
        {DRAWINGS[kind]}
      </svg>
      {source && <span className="sr-only">{source}</span>}
    </span>
  )
}

/** A drawing for the picker buttons (no copy text) */
export function EmojiIcon({ kind, className = '' }: { kind: EmojiKind; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      className={`[--emoji-accent:var(--color-accent-600)] dark:[--emoji-accent:var(--color-accent-400)] ${className}`}>
      {DRAWINGS[kind]}
    </svg>
  )
}

/**
 * Comment text as React nodes: text stays text, the custom emoji become drawings.
 * `allowLarge`: a comment of only one to three emoji (and spaces) shows them bigger.
 */
export function CommentText({ text, allowLarge = false }: { text: string; allowLarge?: boolean }) {
  const parts = parseCommentText(text)
  const emoji = parts.filter(p => typeof p !== 'string')
  const only = emoji.length >= 1 && emoji.length <= 3 && parts.every(p => typeof p !== 'string' || p.trim() === '')
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? p : <CommentEmoji key={i} kind={p.kind} source={p.source} large={allowLarge && only} />,
      )}
    </>
  )
}

/**
 * Puts an emoji into the text at the selection, with a space before it unless it starts the text or follows
 * whitespace, and a space after it unless whitespace or closing punctuation follows. Returns null when the result passes the limit.
 */
export function insertEmoji(text: string, start: number, end: number, emoji: string): { text: string; caret: number } | null {
  const before = text.slice(0, start)
  const after = text.slice(end)
  const lead = before !== '' && !/\s$/.test(before) ? ' ' : ''
  const trail = /^[\s.,;:!?)]/.test(after) ? '' : ' '
  // Without the trailing space if only that one no longer fits
  for (const tail of trail ? [trail, ''] : ['']) {
    const inserted = lead + emoji + tail
    const next = before + inserted + after
    if (commentLength(next) <= COMMENT_MAX_LENGTH) return { text: next, caret: before.length + inserted.length }
  }
  return null
}
