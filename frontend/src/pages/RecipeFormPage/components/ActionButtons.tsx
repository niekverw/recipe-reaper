import { CheckIcon } from '@heroicons/react/24/outline'
import LoadingSpinner from './LoadingSpinner'

interface ActionButtonsProps {
  loading: boolean
  isEdit: boolean
  onCancel: () => void
}

const ActionButtons = ({ loading, isEdit, onCancel }: ActionButtonsProps) => (
  <div
    className="flex justify-center gap-3 pt-4 pb-24"
  >
    <button
      type="submit"
      disabled={loading}
      className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium rounded-lg transition-colors duration-200"
    >
      {loading ? (
        <>
          <LoadingSpinner />
          {isEdit ? 'Updating...' : 'Creating...'}
        </>
      ) : (
        <>
          <CheckIcon className="w-4 h-4" />
          {isEdit ? 'Update Recipe' : 'Save Recipe'}
        </>
      )}
    </button>

    <button
      type="button"
      onClick={onCancel}
      disabled={loading}
      className="inline-flex items-center gap-2 px-6 py-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 text-gray-700 dark:text-gray-300 text-sm font-medium rounded-lg transition-colors duration-200"
    >
      Cancel
    </button>
  </div>
)

export default ActionButtons
