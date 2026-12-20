import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { EyeIcon, LockClosedIcon } from '@heroicons/react/24/outline'
import { Button } from '../ui/Button'

/** A card of rows, divided by hairlines. Used for every settings group. */
export function SettingsCard({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-surface dark:divide-stone-800 dark:border-stone-800">
      {children}
    </div>
  )
}

/** A titled group of settings. */
export function SettingsGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-heading text-stone-900 dark:text-stone-50">{title}</h2>
      {children}
    </section>
  )
}

interface SettingRowProps {
  label: string
  /** Shown while not editing */
  value?: ReactNode
  /** Visible text of the quiet action, e.g. Edit, Change, Set */
  actionText?: string
  /** Accessible name of the action, e.g. "Edit name" */
  actionLabel?: string
  /** Id of the field the label points at while editing (single-field editors) */
  fieldId?: string
  /** Open the editor on first render (deep link) */
  startEditing?: boolean
  /** The editor. Call close() after saving or to cancel; focus goes back to the action. */
  editor?: (close: () => void) => ReactNode
  /** Who can see this value: a <Visibility> line, shown under the value and kept while editing */
  visibility?: ReactNode
}

/** One quiet line saying who can see a setting. `private` shows a lock, `shared` an eye. */
export function Visibility({ kind, children }: { kind: 'private' | 'shared'; children: ReactNode }) {
  const Icon = kind === 'private' ? LockClosedIcon : EyeIcon
  return (
    <p className="flex items-start gap-1.5 text-xs text-stone-500 dark:text-stone-400">
      <Icon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

const LABEL = 'text-sm text-stone-500 dark:text-stone-400'

/**
 * One line of a settings card: label, value as text, and a quiet action that opens an
 * inline editor in place of the value. Escape inside the editor cancels.
 */
export function SettingRow({ label, value, actionText = 'Edit', actionLabel, fieldId, startEditing = false, editor, visibility }: SettingRowProps) {
  const [editing, setEditing] = useState(startEditing)
  const actionRef = useRef<HTMLButtonElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const returnFocus = useRef(false)

  useEffect(() => {
    if (editing) {
      editorRef.current?.querySelector<HTMLElement>('input:not([type=hidden]):not([hidden]), select, textarea')?.focus()
    } else if (returnFocus.current) {
      returnFocus.current = false
      actionRef.current?.focus()
    }
  }, [editing])

  const close = () => {
    returnFocus.current = true
    setEditing(false)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault()
      close()
    }
  }

  const labelEl = editing && fieldId
    ? <label htmlFor={fieldId} className={`${LABEL} sm:pt-2`}>{label}</label>
    : <span className={`${LABEL} ${editing ? 'sm:pt-2' : ''}`}>{label}</span>

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:gap-x-6 sm:px-5 ${editing ? 'sm:items-start' : 'sm:items-center sm:min-h-14'}`}>
      <div className="col-start-1 row-start-1">{labelEl}</div>
      {editing && editor ? (
        <div ref={editorRef} onKeyDown={onKeyDown} className="col-span-2 col-start-1 row-start-2 mt-1.5 sm:col-span-2 sm:col-start-2 sm:row-start-1 sm:mt-0">
          {editor(close)}
        </div>
      ) : (
        <div className="col-start-1 row-start-2 mt-0.5 min-w-0 text-[0.9375rem] text-stone-900 [overflow-wrap:anywhere] sm:col-start-2 sm:row-start-1 sm:mt-0 sm:text-sm dark:text-stone-50">
          {value}
        </div>
      )}
      {!editing && editor && (
        <div className="col-start-2 row-span-2 row-start-1 self-center sm:col-start-3 sm:row-span-1">
          <Button ref={actionRef} variant="ghost" size="sm" aria-label={actionLabel} onClick={() => setEditing(true)} className="-mr-2">
            {actionText}
          </Button>
        </div>
      )}
      {visibility && (
        <div id={fieldId ? `${fieldId}-visibility` : undefined} className="col-span-2 col-start-1 row-start-3 mt-1 sm:col-start-2 sm:row-start-2">{visibility}</div>
      )}
    </div>
  )
}

interface RowFormProps {
  onSubmit: () => void
  onCancel: () => void
  saving: boolean
  saveDisabled?: boolean
  saveText?: string
  children: ReactNode
}

/** Editor body: fields, then Save and Cancel. Enter submits. */
export function RowForm({ onSubmit, onCancel, saving, saveDisabled = false, saveText = 'Save', children }: RowFormProps) {
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!saving && !saveDisabled) onSubmit()
  }
  return (
    <form onSubmit={submit} noValidate className="max-w-md space-y-3">
      {children}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" loading={saving} disabled={saveDisabled}>
          {saving ? 'Saving...' : saveText}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>Cancel</Button>
      </div>
    </form>
  )
}

/** Error text under a field, announced when it appears. */
export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return <p id={id} role="alert" className="mt-1.5 text-sm text-red-700 dark:text-red-400">{children}</p>
}

/** Red ring on a field marked aria-invalid (add to FIELD) */
export const INVALID = 'aria-invalid:ring-red-600 aria-invalid:focus:ring-red-600 dark:aria-invalid:ring-red-400 dark:aria-invalid:focus:ring-red-400'

export const HINT = 'mt-1.5 text-xs text-stone-500 dark:text-stone-400'
