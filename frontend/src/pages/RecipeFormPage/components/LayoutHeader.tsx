import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { IconButton } from '../../../components/ui/Button'

interface LayoutHeaderProps {
  isEdit: boolean
  onBack: () => void
}

const LayoutHeader = ({ isEdit, onBack }: LayoutHeaderProps) => (
  <div className="flex items-start gap-3 mb-8">
    <IconButton icon={ArrowLeftIcon} label="Go back" onClick={onBack} className="-ml-2 mt-0.5" />
    <div>
      <h1 className="text-title text-stone-900 dark:text-stone-50">
        {isEdit ? 'Edit Recipe' : 'Add New Recipe'}
      </h1>
      <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
        {isEdit ? 'Update your recipe details' : 'Create and share your culinary masterpiece'}
      </p>
    </div>
  </div>
)

export default LayoutHeader
