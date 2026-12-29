/** Tells the offline library that the user created, changed or deleted a recipe. */
type Listener = (change: { deletedId?: string }) => void

const listeners = new Set<Listener>()

export function onRecipeChange(fn: Listener): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function emitRecipeChange(change: { deletedId?: string } = {}) {
  listeners.forEach(fn => fn(change))
}
