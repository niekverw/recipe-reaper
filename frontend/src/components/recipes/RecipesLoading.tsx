export function RecipesLoading({ humor }: { humor: string }) {
  return (
    <div className="text-center py-12">
      <div className="w-8 h-8 border-4 border-gray-300 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
      <p className="text-gray-600 dark:text-gray-400">Loading recipes...</p>
      <p className="text-sm text-gray-500 dark:text-gray-500 mt-2 italic">
        {humor}
      </p>
    </div>
  )
}
