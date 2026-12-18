import { XMarkIcon } from '@heroicons/react/24/outline'

interface ActiveTagChipsProps {
  tags: string[]
  onRemove: (tag: string) => void
  onClear: () => void
}

export function ActiveTagChips({ tags, onRemove, onClear }: ActiveTagChipsProps) {
  if (tags.length === 0) return null
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200/60 bg-blue-50/70 p-2 dark:border-blue-800/60 dark:bg-blue-900/20">
      <span className="text-xs font-semibold uppercase tracking-wide text-blue-800 dark:text-blue-100">
        Active
      </span>
      {tags.map(tag => (
        <button
          key={tag}
          type="button"
          onClick={() => onRemove(tag)}
          className="inline-flex items-center gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 bg-white px-2 py-1 text-sm text-blue-700 shadow-sm transition-colors hover:bg-blue-100 dark:bg-blue-900/40 dark:text-blue-100 dark:hover:bg-blue-800/60"
        >
          {tag}
          <XMarkIcon className="h-3 w-3" />
        </button>
      ))}
      <button
        type="button"
        onClick={onClear}
        className="ml-auto rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 text-sm font-medium text-blue-700 underline-offset-2 transition-colors hover:text-blue-900 dark:text-blue-200 dark:hover:text-blue-100"
      >
        Clear
      </button>
    </div>
  )
}
