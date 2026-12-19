import { useMemo } from 'react'

interface TagFilterPanelProps {
  id?: string
  availableTags: string[]
  selectedTags: string[]
  onAdd: (tag: string) => void
}

export function TagFilterPanel({ id, availableTags, selectedTags, onAdd }: TagFilterPanelProps) {
  const unselected = useMemo(
    () => availableTags.filter(tag => !selectedTags.includes(tag)),
    [availableTags, selectedTags]
  )

  return (
    <div id={id} className="mt-3 rounded-xl bg-stone-900/[0.03] p-3 dark:bg-white/[0.03]">
      {unselected.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {unselected.map(tag => (
            <button
              key={tag}
              type="button"
              onClick={() => onAdd(tag)}
              className="inline-flex h-8 items-center rounded-md bg-surface px-2.5 text-[0.8125rem] text-stone-700 ring-1 ring-inset ring-stone-200 transition-colors active:translate-y-px motion-reduce:transition-none hover:ring-stone-400 hover:text-stone-900 pointer-coarse:h-9 dark:text-stone-300 dark:ring-stone-700 dark:hover:ring-stone-500 dark:hover:text-stone-100"
            >
              {tag}
            </button>
          ))}
        </div>
      ) : (
        <p className="py-1 text-center text-sm text-stone-500 dark:text-stone-400">
          All tags are already selected
        </p>
      )}
    </div>
  )
}
