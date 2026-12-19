import type { RecipeFormData } from '../types'
import { visibilityLabel } from '../../../utils/visibility'

export type ChangeKind = 'text' | 'lines' | 'scalar' | 'list' | 'flag' | 'image'

export interface FieldChange {
  key: string
  label: string
  kind: ChangeKind
  before: string
  after: string
}

const norm = (s: string | undefined) => (s ?? '').replace(/\r\n/g, '\n')
const num = (n: number | undefined) => (n === undefined || n === null ? '' : String(n))

/** Returns only the fields that differ between the saved and the current form values. */
export function getFormChanges(saved: RecipeFormData, current: RecipeFormData): FieldChange[] {
  const out: FieldChange[] = []
  const add = (key: string, label: string, kind: ChangeKind, before: string, after: string) => {
    if (before !== after) out.push({ key, label, kind, before, after })
  }

  add('name', 'Name', 'text', norm(saved.name), norm(current.name))
  add('description', 'Description', 'text', norm(saved.description), norm(current.description))
  add('ingredients', 'Ingredients', 'lines', norm(saved.ingredients), norm(current.ingredients))
  add('instructions', 'Instructions', 'lines', norm(saved.instructions), norm(current.instructions))
  add('prepTimeMinutes', 'Prep time (min)', 'scalar', num(saved.prepTimeMinutes), num(current.prepTimeMinutes))
  add('cookTimeMinutes', 'Cook time (min)', 'scalar', num(saved.cookTimeMinutes), num(current.cookTimeMinutes))
  add('totalTimeMinutes', 'Total time (min)', 'scalar', num(saved.totalTimeMinutes), num(current.totalTimeMinutes))
  add('servings', 'Servings', 'scalar', num(saved.servings), num(current.servings))
  add('tags', 'Tags', 'list', (saved.tags ?? []).join(', '), (current.tags ?? []).join(', '))
  add('language', 'Language', 'scalar', saved.language ?? '', current.language ?? '')
  add('visibility', 'Visibility', 'scalar', visibilityLabel(saved.visibility), visibilityLabel(current.visibility))
  add('image', 'Image', 'image', saved.image ?? '', current.image ?? '')
  return out
}
