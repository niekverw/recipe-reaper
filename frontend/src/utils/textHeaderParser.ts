import { isHeaderStep } from './instructionNormalizer'

export type TextSegment =
  | { type: 'header'; content: string }
  | { type: 'text'; content: string }
  | { type: 'list'; items: string[]; content: string }

export interface InlineSpan {
  text: string
  bold: boolean
}

const BULLET_LINE = /^[ \t]*(?:[-•]|\*(?=[ \t]))[ \t]+(\S.*)$/
const WHOLE_LINE_HEADER = /^\*([^*\n]+)\*$/

export class TextHeaderParser {
  /**
   * Parse description/notes/instruction text into header, text and list segments.
   * A `*Header*` (or `**Header**`) is a header only when it is the WHOLE line; inline emphasis
   * (`*Lead:* text`, `**Lead**: text`) stays inside text/list items — see parseInline.
   * Lines starting with `- ` or `• ` form lists (consecutive lines grouped).
   */
  static parseText(text: string): TextSegment[] {
    if (!text) return []

    const normalized = text
      // Whole lines wrapped in one-or-more asterisks (`**Header**`, `* Header *`) -> `*Header*`
      .replace(/^[ \t]*\*+\s*([^*\n]+?)\s*\*+[ \t]*$/gm, '*$1*')
      // Short unclosed `*Header` line without a sentence body
      .replace(/^[ \t]*\*\s*([^\n*]+)$/gm, (line, inner) => (isHeaderStep(line) ? `*${inner}*` : line))

    const segments: TextSegment[] = []
    let para: string[] = []
    let items: string[] = []
    const flushPara = () => {
      const content = para.join('\n').trim()
      if (content) segments.push({ type: 'text', content })
      para = []
    }
    const flushList = () => {
      if (items.length) segments.push({ type: 'list', items, content: items.join('\n') })
      items = []
    }

    for (const rawLine of normalized.split(/\r?\n/)) {
      const line = rawLine.trim()
      const bullet = rawLine.match(BULLET_LINE)
      const header = line.match(WHOLE_LINE_HEADER)
      if (header) {
        flushPara(); flushList()
        segments.push({ type: 'header', content: this.stripLeadingNumber(header[1].trim()) })
      } else if (bullet) {
        flushPara()
        items.push(bullet[1].trim())
      } else if (!line) {
        // Keep the blank line inside the text segment so TextWithHeaders renders separate paragraphs
        flushList()
        if (para.length) para.push('')
      } else {
        flushList()
        para.push(line)
      }
    }
    flushPara(); flushList()

    if (segments.length === 0 && text.trim()) segments.push({ type: 'text', content: text })
    return segments
  }

  /**
   * Inline emphasis -> spans. `*x*`, `**x**`, `*Lead:* x`, `**Lead**: x` become bold spans
   * (a colon right after the closing marker joins the bold lead). Stray asterisks are removed,
   * but those between word characters (`a*b`) are kept.
   */
  static parseInline(text: string): InlineSpan[] {
    const spans: InlineSpan[] = []
    const re = /\*{1,2}(?=[^\s*])([^*\n]*?[^\s*])\*{1,2}(:?)/g
    const push = (t: string, bold: boolean) => {
      const clean = bold ? t : t.replace(/(?<![\p{L}\p{N}])\*+|\*+(?![\p{L}\p{N}])/gu, '')
      if (clean) spans.push({ text: clean, bold })
    }
    let last = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      push(text.slice(last, m.index), false)
      const inner = m[1].trim()
      push(m[2] && !inner.endsWith(':') ? inner + ':' : inner, true)
      last = re.lastIndex
    }
    push(text.slice(last), false)
    return spans
  }

  /**
   * Strip leading numbers and dots from header content (for instructions)
   */
  private static stripLeadingNumber(content: string): string {
    // Remove patterns like "1. ", "12. ", "1.", "12." from the beginning
    return content.replace(/^\d+\.?\s*/, '').trim()
  }

  /**
   * Check if text contains any header lines
   */
  static hasInlineHeaders(text: string): boolean {
    return this.parseText(text).some((seg) => seg.type === 'header')
  }

  /**
   * Check if text is purely a header (only contains *header* and whitespace)
   */
  static isPureHeader(text: string): boolean {
    const trimmed = text.trim()
    // A header is `*header*`, or a short unclosed `*header` line without a sentence body.
    // `*Lead-in: body` / `*Lead-in:* body` are regular steps with a bold lead-in.
    return isHeaderStep(trimmed)
  }
}