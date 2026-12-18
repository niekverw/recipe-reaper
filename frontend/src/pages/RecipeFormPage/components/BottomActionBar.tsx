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
    <div className="flex items-center gap-3 px-3 py-2 max-w-3xl mx-auto">
      <button
        type="button"
        onClick={onCancel}
        disabled={loading}
        className="flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-gray-600 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
      >
        <XMarkIcon className="w-4 h-4" />
        <span className="text-xs font-medium">Cancel</span>
      </button>
      <button
        type="submit"
        form="recipe-form"
        disabled={loading || !isFormValid}
        className="flex min-h-12 flex-[2] flex-col items-center justify-center gap-0.5 rounded-lg bg-blue-600 px-2 text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
      >
        {loading ? (
          <LoadingSpinner size="sm" colorClass="border-white" />
        ) : (
          <CheckIcon className="w-4 h-4" />
        )}
        <span className="text-xs font-medium">
          {loading ? (isEdit ? 'Updating...' : 'Creating...') : (isEdit ? 'Update' : 'Save')}
        </span>
      </button>
    </div>
  </div>
)

export default BottomActionBar
