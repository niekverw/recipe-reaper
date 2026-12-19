import { useMemo } from 'react'
import { diffLines, diffWordsWithSpace, type ChangeObject } from 'diff'
import type { RecipeFormData } from '../types'
import { getFormChanges, type FieldChange } from '../utils/formChanges'

const INS = 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200'
const DEL = 'bg-rose-100 text-rose-900 line-through dark:bg-rose-900/40 dark:text-rose-200'

const Parts = ({ parts }: { parts: ChangeObject<string>[] }) => (
  <>
    {parts.map((p, i) =>
      p.added ? <ins key={i} className={`${INS} no-underline`}>{p.value}</ins>
      : p.removed ? <del key={i} className={DEL}>{p.value}</del>
      : <span key={i}>{p.value}</span>
    )}
  </>
)

/** Line diff; a removed block directly followed by an added block gets a word diff per pair. */
function lineParts(before: string, after: string): ChangeObject<string>[] {
  const lines = diffLines(before, after)
  const out: ChangeObject<string>[] = []
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i]
    const next = lines[i + 1]
    if (cur.removed && next?.added && cur.count === next.count) {
      out.push(...diffWordsWithSpace(cur.value, next.value))
      i++
    } else out.push(cur)
  }
  return out
}

const FieldDiff = ({ change }: { change: FieldChange }) => {
  const { kind, before, after } = change
  if (kind === 'image') return <span>changed</span>
  if (kind === 'text') return <Parts parts={diffWordsWithSpace(before, after)} />
  if (kind === 'lines') return <Parts parts={lineParts(before, after)} />
  return (
    <span>
      <span className="text-stone-500">{before || '—'}</span> → <span className="font-medium">{after || '—'}</span>
    </span>
  )
}

interface ChangesDiffProps {
  saved: RecipeFormData
  current: RecipeFormData
  /** Diffs are only computed while open (large descriptions stay responsive). */
  open: boolean
}

const ChangesDiff = ({ saved, current, open }: ChangesDiffProps) => {
  const changes = useMemo(() => (open ? getFormChanges(saved, current) : []), [open, saved, current])
  if (!open) return null
  if (changes.length === 0) return <p className="text-sm text-stone-600 dark:text-stone-400">No changes</p>
  return (
    <div className="space-y-4">
      {changes.map(c => (
        <section key={c.key}>
          <h3 className="mb-1 text-sm font-semibold text-stone-700 dark:text-stone-300">{c.label}</h3>
          <div className="whitespace-pre-wrap break-words rounded-lg bg-stone-50 p-3 text-sm text-stone-800 dark:bg-stone-900 dark:text-stone-200">
            <FieldDiff change={c} />
          </div>
        </section>
      ))}
    </div>
  )
}

export default ChangesDiff
