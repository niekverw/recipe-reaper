import { useMemo } from 'react'

interface TagFilterPanelProps {
  availableTags: string[]
  selectedTags: string[]
  onAdd: (tag: string) => void
}

export function TagFilterPanel({ availableTags, selectedTags, onAdd }: TagFilterPanelProps) {
  const unselected = useMemo(
    () => availableTags.filter(tag => !selectedTags.includes(tag)),
    [availableTags, selectedTags]
  )

  return (
    <div className="mt-3 border-t border-gray-200 pt-3 dark:border-gray-700">
      {unselected.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {unselected.map(tag => (
            <button
              key={tag}
              onClick={() => onAdd(tag)}
              className="rounded-md border border-gray-200 bg-white px-2 py-1 text-left text-sm text-gray-700 transition-colors hover:border-blue-400 hover:bg-blue-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:border-blue-500 dark:hover:bg-blue-900/20"
            >
              {tag}
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-lg bg-gray-50 py-2 text-center text-sm text-gray-500 dark:bg-gray-800/40 dark:text-gray-400">
          All tags are already selected
        </p>
      )}
    </div>
  )
}
