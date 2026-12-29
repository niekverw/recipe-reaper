import { CheckIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { Button } from '../../../components/ui/Button'

interface BottomActionBarProps {
  loading: boolean
  isEdit: boolean
  isFormValid: boolean
  onCancel: () => void
  hasChanges?: boolean
  onShowChanges?: () => void
  offline?: boolean
}

const BottomActionBar = ({ loading, isEdit, isFormValid, onCancel, hasChanges, onShowChanges, offline }: BottomActionBarProps) => (
  <div className="fixed bottom-0 left-0 right-0 bg-surface border-t border-stone-200 dark:border-stone-800 z-40 safe-area-inset-bottom">
    <div className="flex items-center gap-2 px-4 py-2.5 max-w-3xl mx-auto">
      {hasChanges && (
        <Button variant="ghost" size="lg" onClick={onShowChanges} disabled={loading}>
          Show changes
        </Button>
      )}
      <Button variant="secondary" size="lg" icon={XMarkIcon} onClick={onCancel} disabled={loading} className="flex-1">
        Cancel
      </Button>
      <Button
        type="submit"
        form="recipe-form"
        variant="primary"
        size="lg"
        icon={CheckIcon}
        loading={loading}
        disabled={!isFormValid || offline}
        className="flex-[2]"
      >
        {loading ? (isEdit ? 'Updating...' : 'Creating...') : (isEdit ? 'Update' : 'Save')}
      </Button>
    </div>
  </div>
)

export default BottomActionBar
