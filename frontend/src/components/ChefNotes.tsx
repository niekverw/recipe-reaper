import { ReactNode, useState } from 'react'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import { Button } from './ui/Button'
import { normalizeChefNotes, ChefNotes as ChefNotesData } from '../utils/chefNotes'
import { splitLeadIn } from '../utils/instructionNormalizer'

export function parseChefNotes(raw: string): ChefNotesData | null {
  try {
    return normalizeChefNotes(JSON.parse(raw))
  } catch {
    return null
  }
}

export interface NoteRow { lead?: string; text: string }

const withColon = (s: string) => (/[:?!]$/.test(s) ? s : `${s.replace(/\.$/, '')}:`)
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Key tips: `*Lead-in:* body` → bold lead; otherwise plain. */
export function tipRow(text: string): NoteRow {
  const m = splitLeadIn(text)
  return m ? { lead: withColon(m.lead), text: m.body } : { text }
}

/** Variations: "Name: description" → bold "Name:" when the name is short (≤ 6 words). */
export function variationRow(text: string): NoteRow {
  const lead = splitLeadIn(text)
  if (lead) return { lead: withColon(lead.lead), text: lead.body }
  const i = text.indexOf(': ')
  if (i > 0) {
    const name = text.slice(0, i).trim()
    const body = text.slice(i + 2).trim()
    if (name && body && name.split(/\s+/).length <= 6) return { lead: `${name}:`, text: body }
  }
  return { text }
}

/** Substitutions: "Bacon → 4 ounces diced pancetta:" + effect. */
export function substitutionRow(s: { ingredient: string; swap: string; effect: string }): NoteRow {
  const lead = `${capitalize(s.ingredient)} → ${s.swap}`
  return s.effect ? { lead: withColon(lead), text: s.effect } : { lead, text: '' }
}

/** Troubleshooting: "Problem:" + fix. */
export function troubleshootingRow(t: { problem: string; fix: string }): NoteRow {
  return t.fix ? { lead: withColon(t.problem), text: t.fix } : { lead: t.problem, text: '' }
}

function Rows({ rows }: { rows: NoteRow[] }) {
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={i}>
          {r.lead && <strong className="font-semibold text-stone-900 dark:text-stone-50">{r.lead}</strong>}
          {r.lead && r.text ? ' ' : null}
          {r.text}
        </li>
      ))}
    </ul>
  )
}

interface SectionProps {
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}

function Section({ title, open, onOpenChange, children }: SectionProps) {
  return (
    <details
      className="group border-b border-stone-200 dark:border-stone-800"
      open={open}
      onToggle={(e) => onOpenChange(e.currentTarget.open)}
    >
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
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({})
  const notes = parseChefNotes(raw)
  if (!notes) {
    return <p className="text-stone-600 dark:text-stone-400">AI-enhanced notes available but format is invalid.</p>
  }
  const stamp = notes.generatedAt ?? updatedAt
  const date = stamp && !isNaN(Date.parse(stamp))
    ? new Date(stamp).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : null
  const hasAhead = notes.makeAhead || notes.storage
  const sectionKeys = [
    notes.substitutions.length > 0 ? 'substitutions' : null,
    notes.variations.length > 0 ? 'variations' : null,
    notes.troubleshooting.length > 0 ? 'troubleshooting' : null,
    hasAhead ? 'ahead' : null,
    notes.serving.length > 0 ? 'serving' : null,
    notes.background ? 'background' : null,
  ].filter((k): k is string => k !== null)
  const allOpen = sectionKeys.length > 0 && sectionKeys.every((k) => openMap[k])
  const setAll = (open: boolean) =>
    setOpenMap(Object.fromEntries(sectionKeys.map((k) => [k, open])))
  const sectionProps = (key: string) => ({
    open: !!openMap[key],
    onOpenChange: (open: boolean) => setOpenMap((m) => ({ ...m, [key]: open })),
  })

  return (
    <div className="max-w-[65ch]">
      {notes.keyTips.length > 0 && (
        <div className="mb-4 text-stone-700 dark:text-stone-300">
          <h3 className="mb-3 font-serif text-lg font-semibold text-stone-900 dark:text-stone-50">Key tips</h3>
          <Rows rows={notes.keyTips.map(tipRow)} />
        </div>
      )}

      <div className="border-t border-stone-200 dark:border-stone-800">
        {notes.substitutions.length > 0 && (
          <Section title="Substitutions" {...sectionProps('substitutions')}>
            <Rows rows={notes.substitutions.map(substitutionRow)} />
          </Section>
        )}
        {notes.variations.length > 0 && (
          <Section title="Variations & fusion" {...sectionProps('variations')}><Rows rows={notes.variations.map(variationRow)} /></Section>
        )}
        {notes.troubleshooting.length > 0 && (
          <Section title="Troubleshooting" {...sectionProps('troubleshooting')}>
            <Rows rows={notes.troubleshooting.map(troubleshootingRow)} />
          </Section>
        )}
        {hasAhead && (
          <Section title="Make ahead & storage" {...sectionProps('ahead')}>
            <Rows
              rows={[
                ...(notes.makeAhead ? [{ lead: 'Make ahead:', text: notes.makeAhead }] : []),
                ...(notes.storage ? [{ lead: 'Storage:', text: notes.storage }] : []),
              ]}
            />
          </Section>
        )}
        {notes.serving.length > 0 && (
          <Section title="Serving" {...sectionProps('serving')}><Rows rows={notes.serving.map((text) => ({ text }))} /></Section>
        )}
        {notes.background && (
          <Section title="Background" {...sectionProps('background')}><p>{notes.background}</p></Section>
        )}
      </div>

      {(date || sectionKeys.length >= 2) && (
        <div className="mt-4 flex items-center justify-between gap-3">
          {date ? <p className="text-xs text-stone-500 dark:text-stone-400">Generated {date}</p> : <span />}
          {sectionKeys.length >= 2 && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={allOpen}
              onClick={() => setAll(!allOpen)}
              className="-mr-2.5 text-xs"
            >
              {allOpen ? 'Collapse all' : 'Expand all'}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
