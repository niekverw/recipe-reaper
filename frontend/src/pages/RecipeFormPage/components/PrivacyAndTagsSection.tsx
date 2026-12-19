import { GlobeAltIcon, LockClosedIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import TagInput from '../../../components/TagInput'
import AlertBanner from '../../../components/AlertBanner'
import { Household, User } from '../../../types/user'
import { RecipeFormData } from '../types'
import { Visibility } from '../../../services/api'
import { VISIBILITY_LABEL } from '../../../utils/visibility'

interface PrivacyAndTagsSectionProps {
  formData: RecipeFormData
  onPrivacyChange: (visibility: Visibility) => void
  privacyError: string | null
  setPrivacyError: (value: string | null) => void
  privacyMessage: string
  availableTags: string[]
  onTagsChange: (tags: string[]) => void
  loading: boolean
  user: User | null
  household: Household | null
}

const OPTIONS: { value: Visibility; Icon: typeof GlobeAltIcon }[] = [
  { value: 'household', Icon: LockClosedIcon },
  { value: 'friends', Icon: UserGroupIcon },
  { value: 'public', Icon: GlobeAltIcon }
]

const hint = (visibility: Visibility, household: Household | null) => {
  if (visibility === 'public') return 'Anyone can view and copy this recipe.'
  if (visibility === 'friends') return 'You, your household and your friends can see this recipe. Only your household can edit it.'
  return household
    ? `Only you and your household (${household.name}) can view and edit this recipe.`
    : 'Only you can view and edit this recipe.'
}

const PrivacyAndTagsSection = ({
  formData,
  onPrivacyChange,
  privacyError,
  setPrivacyError,
  privacyMessage,
  availableTags,
  onTagsChange,
  loading,
  user,
  household
}: PrivacyAndTagsSectionProps) => (
    <div className="space-y-4">
      {user && (
        <div>
          <label className="block text-sm font-medium mb-3 text-stone-900 dark:text-stone-50">
            Recipe Privacy
          </label>
          <div className="space-y-3">
            <div role="group" aria-label="Recipe privacy" className="flex gap-0.5 rounded-lg bg-stone-900/[0.04] p-0.5 dark:bg-white/[0.05]">
              {OPTIONS.map(({ value, Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => onPrivacyChange(value)}
                  aria-pressed={formData.visibility === value}
                  className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors pointer-coarse:h-9 ${
                    formData.visibility === value
                      ? 'bg-surface text-stone-900 shadow-[0_1px_2px_rgb(28_25_23/0.08)] ring-1 ring-stone-200 dark:text-stone-50 dark:ring-stone-700'
                      : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  {VISIBILITY_LABEL[value]}
                </button>
              ))}
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {hint(formData.visibility, household)}
            </p>

            {privacyError && (
              <AlertBanner
                variant="error"
                description={privacyError}
                onDismiss={() => setPrivacyError(null)}
                isCompact
              />
            )}

            {privacyMessage && (
              <AlertBanner
                variant="info"
                description={privacyMessage}
                isCompact
              />
            )}
          </div>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-1.5 text-stone-800 dark:text-stone-200">
          Tags
        </label>
        <TagInput
          tags={formData.tags}
          onTagsChange={onTagsChange}
          availableTags={availableTags}
          placeholder="Add tags like 'vegetarian', 'quick', 'dessert'..."
          disabled={loading}
        />
      </div>
    </div>
)

export default PrivacyAndTagsSection
