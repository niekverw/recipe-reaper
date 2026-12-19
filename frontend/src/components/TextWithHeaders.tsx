import { TextHeaderParser } from '../utils/textHeaderParser'

interface TextWithHeadersProps {
  text: string
  className?: string
}

/** Inline emphasis / lead-ins render as bold, same look as instruction lead-ins. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {TextHeaderParser.parseInline(text).map((span, i) =>
        span.bold ? (
          <strong key={i} className="font-semibold text-stone-900 dark:text-stone-50">
            {span.text}
          </strong>
        ) : (
          <span key={i}>{span.text}</span>
        )
      )}
    </>
  )
}

export default function TextWithHeaders({ text, className = '' }: TextWithHeadersProps) {
  if (!text) return null

  const segments = TextHeaderParser.parseText(text)

  if (segments.length === 0) return null

  return (
    <div className={className}>
      {segments.map((segment, index) => {
        if (segment.type === 'header') {
          return (
            <strong
              key={index}
              className="font-semibold text-stone-900 dark:text-stone-50 block mb-2 mt-4 first:mt-0"
            >
              {segment.content}
            </strong>
          )
        } else if (segment.type === 'list') {
          return (
            <ul key={index} className="my-2 list-disc space-y-1 pl-5">
              {segment.items.map((item, i) => (
                <li key={i}>
                  <Inline text={item} />
                </li>
              ))}
            </ul>
          )
        } else {
          // Split text into paragraphs (double newlines) and preserve single newlines within paragraphs
          const paragraphs = segment.content.trim().split(/\n\s*\n+/)

          return (
            <div key={index}>
              {paragraphs.map((paragraph, paragraphIndex) => {
                const trimmedParagraph = paragraph.trim()
                if (!trimmedParagraph) return null

                return (
                  <p key={paragraphIndex} className={paragraphIndex > 0 ? "mt-4" : ""}>
                    {trimmedParagraph.split('\n').map((line, lineIndex, lines) => (
                      <span key={lineIndex}>
                        <Inline text={line} />
                        {lineIndex < lines.length - 1 && <br />}
                      </span>
                    ))}
                  </p>
                )
              })}
            </div>
          )
        }
      })}
    </div>
  )
}