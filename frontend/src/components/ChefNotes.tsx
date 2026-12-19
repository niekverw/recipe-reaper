import { ReactNode } from 'react'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import { normalizeChefNotes, ChefNotes as ChefNotesData } from '../utils/chefNotes'
import { splitLeadIn } from '../utils/instructionNormalizer'

export function parseChefNotes(raw: string): ChefNotesData | null {
  try {
    return normalizeChefNotes(JSON.parse(raw))
  } catch {
    return null
  }
}

/** Renders text with an optional `*bold lead-in:*` prefix. */
function Rich({ text }: { text: string }) {
  const lead = splitLeadIn(text)
  return lead ? (
    <>
      <strong className="font-semibold text-stone-900 dark:text-stone-50">{lead.lead}</strong> {lead.body}
    </>
  ) : (
    <>{text}</>
  )
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span aria-hidden="true" className="mt-[0.7em] size-1 shrink-0 rounded-full bg-accent-500" />
          <span><Rich text={item} /></span>
        </li>
      ))}
    </ul>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-b border-stone-200 dark:border-stone-800">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 font-serif text-lg font-semibold text-stone-900 marker:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 [&::-webkit-details-marker]:hidden dark:text-stone-50">
        {title}
        <ChevronDownIcon className="size-4 shrink-0 text-stone-500 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="pb-4 text-stone-700 dark:text-stone-300">{children}</div>
    </details>
  )
}

interface Props {
  raw: string
  /** Fallback when the notes carry no generatedAt (legacy notes). */
  updatedAt?: string
}

export default function ChefNotes({ raw, updatedAt }: Props) {
  const notes = parseChefNotes(raw)
  if (!notes) {
    return <p className="text-stone-600 dark:text-stone-400">AI-enhanced notes available but format is invalid.</p>
  }
  const stamp = notes.generatedAt ?? updatedAt
  const date = stamp && !isNaN(Date.parse(stamp))
    ? new Date(stamp).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : null
  const hasAhead = notes.makeAhead || notes.storage

  return (
    <div className="max-w-[65ch]">
      {notes.keyTips.length > 0 && (
        <div className="mb-4 text-stone-700 dark:text-stone-300">
          <h3 className="mb-3 font-serif text-lg font-semibold text-stone-900 dark:text-stone-50">Key tips</h3>
          <Bullets items={notes.keyTips} />
        </div>
      )}

      <div className="border-t border-stone-200 dark:border-stone-800">
        {notes.substitutions.length > 0 && (
          <Section title="Substitutions">
            <ul className="space-y-3">
              {notes.substitutions.map((s, i) => (
                <li key={i}>
                  <span className="font-medium text-stone-900 dark:text-stone-50">{s.ingredient} → {s.swap}</span>
                  {s.effect && <span className="block text-sm text-stone-500 dark:text-stone-400">{s.effect}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {notes.variations.length > 0 && (
          <Section title="Variations & fusion"><Bullets items={notes.variations} /></Section>
        )}
        {notes.troubleshooting.length > 0 && (
          <Section title="Troubleshooting">
            <ul className="space-y-3">
              {notes.troubleshooting.map((t, i) => (
                <li key={i}>
                  <strong className="block font-semibold text-stone-900 dark:text-stone-50">{t.problem}</strong>
                  {t.fix && <span>{t.fix}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {hasAhead && (
          <Section title="Make ahead & storage">
            <div className="space-y-3">
              {notes.makeAhead && <p><strong className="font-semibold text-stone-900 dark:text-stone-50">Make ahead.</strong> {notes.makeAhead}</p>}
              {notes.storage && <p><strong className="font-semibold text-stone-900 dark:text-stone-50">Storage.</strong> {notes.storage}</p>}
            </div>
          </Section>
        )}
        {notes.serving.length > 0 && (
          <Section title="Serving"><Bullets items={notes.serving} /></Section>
        )}
        {notes.background && (
          <Section title="Background"><p>{notes.background}</p></Section>
        )}
      </div>

      {date && <p className="mt-4 text-xs text-stone-500 dark:text-stone-400">Generated {date}</p>}
    </div>
  )
}
