import { MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { CONTENT } from '../../constants/content'

export function RecipesEmptyState() {
  return (
    <div className="text-center py-12">
      <div className="max-w-sm mx-auto">
        <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-4">
          <MagnifyingGlassIcon className="w-8 h-8 text-gray-400" />
        </div>
        <h3 className="text-lg font-semibold mb-2 text-gray-900 dark:text-white">{CONTENT.recipes.noResultsTitle}</h3>
        <p className="text-gray-600 dark:text-gray-400 text-sm">{CONTENT.recipes.noResultsMessage}</p>
      </div>
    </div>
  )
}
