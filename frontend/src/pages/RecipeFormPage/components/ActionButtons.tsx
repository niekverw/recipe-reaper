import { CheckIcon } from '@heroicons/react/24/outline'
import { Button } from '../../../components/ui/Button'

interface ActionButtonsProps {
  loading: boolean
  isEdit: boolean
  onCancel: () => void
  hasChanges?: boolean
  onShowChanges?: () => void
  offline?: boolean
}

const ActionButtons = ({ loading, isEdit, onCancel, hasChanges, onShowChanges, offline }: ActionButtonsProps) => (
  <div
    className="flex justify-center gap-3 pt-4 pb-24"
  >
    <Button type="submit" variant="primary" icon={CheckIcon} loading={loading} disabled={offline} className="px-6">
      {loading ? (isEdit ? 'Updating...' : 'Creating...') : (isEdit ? 'Update Recipe' : 'Save Recipe')}
    </Button>
    {hasChanges && (
      <Button variant="ghost" onClick={onShowChanges} className="px-4">
        Show changes
      </Button>
    )}
    <Button variant="secondary" onClick={onCancel} disabled={loading} className="px-6">
      Cancel
    </Button>
  </div>
)

export default ActionButtons
