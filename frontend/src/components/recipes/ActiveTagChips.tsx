import { XMarkIcon } from '@heroicons/react/24/outline'
import { buttonClass } from '../ui/Button'

interface ActiveTagChipsProps {
  tags: string[]
  onRemove: (tag: string) => void
  onClear: () => void
}

export function ActiveTagChips({ tags, onRemove, onClear }: ActiveTagChipsProps) {
  if (tags.length === 0) return null
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs font-medium text-stone-500 dark:text-stone-400">
        Filtered by
      </span>
      {tags.map(tag => (
        <button
          key={tag}
          type="button"
          onClick={() => onRemove(tag)}
          aria-label={`Remove tag ${tag}`}
          className="inline-flex h-7 items-center gap-1 rounded-md bg-accent-50 pl-2.5 pr-1.5 text-[0.8125rem] font-medium text-accent-800 ring-1 ring-inset ring-accent-200 transition-colors hover:bg-accent-100 pointer-coarse:h-9 dark:bg-accent-500/15 dark:text-accent-200 dark:ring-accent-500/30 dark:hover:bg-accent-500/25"
        >
          {tag}
          <XMarkIcon className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
        </button>
      ))}
      <button
        type="button"
        onClick={onClear}
        className={buttonClass({ variant: 'ghost', size: 'sm', className: 'ml-1' })}
      >
        Clear
      </button>
    </div>
  )
}
