const pulse = 'animate-pulse motion-reduce:animate-none'
const bar = 'rounded bg-stone-200 dark:bg-stone-700'

function GridSkeleton() {
  return (
    <div className={`overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-800 ${pulse}`}>
      <div className="h-24 bg-stone-200 dark:bg-stone-700 sm:h-36 md:h-48" />
      <div className="space-y-2 p-2 sm:p-3 md:p-4">
        <div className={`h-4 w-3/4 ${bar}`} />
        <div className={`hidden h-3 w-full sm:block ${bar}`} />
        <div className={`h-3 w-1/2 ${bar}`} />
        <div className={`h-5 w-16 ${bar}`} />
      </div>
    </div>
  )
}

function ListSkeleton() {
  return (
    <div className={`flex items-center gap-3 rounded-xl border border-stone-200 bg-white p-2 dark:border-stone-700 dark:bg-stone-800 sm:p-3 md:p-4 ${pulse}`}>
      <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-stone-200 dark:bg-stone-700 sm:h-12 sm:w-12 md:h-16 md:w-16" />
      <div className="flex-1 space-y-2">
        <div className={`h-4 w-1/2 ${bar}`} />
        <div className={`h-3 w-1/3 ${bar}`} />
      </div>
    </div>
  )
}

export function RecipesLoading({ humor, viewMode = 'grid' }: { humor: string; viewMode?: 'grid' | 'list' }) {
  const count = viewMode === 'grid' ? 8 : 6
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading recipes...</span>
      <div
        aria-hidden="true"
        className={
          viewMode === 'grid'
            ? 'grid grid-cols-2 gap-2 sm:gap-3 md:gap-4 lg:grid-cols-3 xl:grid-cols-4'
            : 'space-y-2 sm:space-y-3'
        }
      >
        {Array.from({ length: count }, (_, i) => (viewMode === 'grid' ? <GridSkeleton key={i} /> : <ListSkeleton key={i} />))}
      </div>
      <p className="mt-6 text-center text-xs text-stone-500 dark:text-stone-400">{humor}</p>
    </div>
  )
}
