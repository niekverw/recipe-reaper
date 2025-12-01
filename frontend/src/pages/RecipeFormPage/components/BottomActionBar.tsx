import { CheckIcon, XMarkIcon } from '@heroicons/react/24/outline'
import LoadingSpinner from './LoadingSpinner'

interface BottomActionBarProps {
  loading: boolean
  isEdit: boolean
  isFormValid: boolean
  onCancel: () => void
}

const BottomActionBar = ({ loading, isEdit, isFormValid, onCancel }: BottomActionBarProps) => (
  <div className="fixed bottom-0 left-0 right-0 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 z-40 safe-area-inset-bottom shadow-lg">
    <div className="flex items-center py-1">
      <button
        type="submit"
        form="recipe-form"
        disabled={loading || !isFormValid}
        className="flex-1 flex flex-col items-center gap-0 px-2 py-1 text-gray-600 dark:text-gray-400 hover:bg-green-500 hover:text-white dark:hover:bg-green-600 dark:hover:text-white transition-colors disabled:opacity-50 rounded-l-md"
      >
        {loading ? (
          <LoadingSpinner size="sm" colorClass="border-gray-600" />
        ) : (
          <CheckIcon className="w-4 h-4" />
        )}
        <span className="text-[10px] font-medium">
          {loading ? (isEdit ? 'Updating...' : 'Creating...') : (isEdit ? 'Update' : 'Save')}
        </span>
      </button>
      <button
        type="button"
        onClick={onCancel}
        disabled={loading}
        className="flex-1 flex flex-col items-center gap-0 px-2 py-1 text-gray-600 dark:text-gray-400 hover:bg-red-500 hover:text-white dark:hover:bg-red-600 dark:hover:text-white transition-colors disabled:opacity-50 rounded-r-md"
      >
        <XMarkIcon className="w-4 h-4" />
        <span className="text-[10px] font-medium">Cancel</span>
      </button>
    </div>
  </div>
)

export default BottomActionBar
