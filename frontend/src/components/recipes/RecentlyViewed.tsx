import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClockIcon } from '@heroicons/react/24/outline'
import { recent, type CachedRecipe } from '../../offline/recent'
import { formatRelativeTime } from '../../offline/relativeTime'
import { buildRecipeImageSources } from '../../utils/recipeImages'
import ResponsiveImage from '../ResponsiveImage'

/** Recipes opened on this device; still readable without a connection. */
export function RecentlyViewed({ userId, reason }: { userId: string | undefined; reason: 'offline' | 'error' }) {
  const [items, setItems] = useState<CachedRecipe[] | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!userId) { setItems([]); return }
    recent.list(userId).then(list => { if (!cancelled) setItems(list) })
    return () => { cancelled = true }
  }, [userId])

  if (items === null) return null

  return (
    <section aria-labelledby="recently-viewed-heading" className="rounded-xl border border-stone-200 bg-surface p-4 dark:border-stone-800">
      <h2 id="recently-viewed-heading" className="flex items-center gap-2 text-heading font-semibold text-stone-900 dark:text-stone-50">
        <ClockIcon className="h-5 w-5" aria-hidden="true" />
        Recently viewed
      </h2>
      <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
        {reason === 'offline' ? "You're offline. " : "Couldn't reach the server. "}
        Recipes you opened on this device are still available.
      </p>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-stone-500 dark:text-stone-400">Nothing saved on this device yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-stone-100 dark:divide-stone-800">
          {items.map(({ recipe, savedAt }) => {
            const { src, imageSizes } = buildRecipeImageSources(recipe)
            return (
              <li key={recipe.id}>
                <Link to={`/recipe/${recipe.id}`} className="flex items-center gap-3 py-2 hover:bg-stone-50 dark:hover:bg-stone-800/60 rounded-lg px-1">
                  {src ? (
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-stone-100 dark:bg-stone-800">
                      <ResponsiveImage src={src} imageSizes={imageSizes} alt="" context="list" loading="lazy" />
                    </div>
                  ) : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-stone-900 dark:text-stone-50">{recipe.name}</span>
                    <span className="block text-xs text-stone-500 dark:text-stone-400">Saved {formatRelativeTime(savedAt)}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
