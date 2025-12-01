import { ArrowLeftIcon } from '@heroicons/react/24/outline'

interface LayoutHeaderProps {
  isEdit: boolean
  onBack: () => void
}

const LayoutHeader = ({ isEdit, onBack }: LayoutHeaderProps) => (
  <div className="flex items-center gap-4 mb-6">
    <button
      onClick={onBack}
      className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
      aria-label="Go back"
    >
      <ArrowLeftIcon className="w-5 h-5 text-gray-600 dark:text-gray-300" />
    </button>
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
        {isEdit ? 'Edit Recipe' : 'Add New Recipe'}
      </h1>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        {isEdit ? 'Update your recipe details' : 'Create and share your culinary masterpiece'}
      </p>
    </div>
  </div>
)

export default LayoutHeader
