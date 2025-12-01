import { GlobeAltIcon, HomeIcon, LockClosedIcon } from '@heroicons/react/24/outline'
import { ReactNode } from 'react'
import TagInput from '../../../components/TagInput'
import AlertBanner from '../../../components/AlertBanner'
import { Household, User } from '../../../types/user'
import { RecipeFormData } from '../types'

interface PrivacyAndTagsSectionProps {
  formData: RecipeFormData
  onPrivacyChange: (isPublic: boolean) => void
  privacyError: string | null
  setPrivacyError: (value: string | null) => void
  privacyMessage: string
  availableTags: string[]
  onTagsChange: (tags: string[]) => void
  loading: boolean
  user: User | null
  household: Household | null
}

const OptionWrapper = ({ children }: { children: ReactNode }) => (
  <div className="flex items-start gap-3">
    {children}
  </div>
)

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
          <label className="block text-sm font-medium mb-3 text-gray-900 dark:text-white">
            Recipe Privacy
          </label>
          <div className="space-y-3">
            <OptionWrapper>
              <input
                type="radio"
                id="privacy-public"
                name="privacy"
                checked={formData.isPublic === true}
                onChange={() => onPrivacyChange(true)}
                className="mt-0.5 w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800"
              />
              <label htmlFor="privacy-public" className="flex-1 cursor-pointer">
                <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
                  <GlobeAltIcon className="w-4 h-4" />
                  Public Recipe
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Anyone can view and copy this recipe. Great for sharing with the community.
                </p>
              </label>
            </OptionWrapper>

            <OptionWrapper>
              <input
                type="radio"
                id="privacy-private"
                name="privacy"
                checked={formData.isPublic === false}
                onChange={() => onPrivacyChange(false)}
                className="mt-0.5 w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800"
              />
              <label htmlFor="privacy-private" className="flex-1 cursor-pointer">
                <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
                  {household ? <HomeIcon className="w-4 h-4" /> : <LockClosedIcon className="w-4 h-4" />}
                  {household ? 'Household Recipe' : 'Private Recipe'}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {household
                    ? `Only you and your household (${household.name}) can view and edit this recipe.`
                    : 'Only you can view and edit this recipe.'}
                </p>
              </label>
            </OptionWrapper>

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
        <label className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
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
