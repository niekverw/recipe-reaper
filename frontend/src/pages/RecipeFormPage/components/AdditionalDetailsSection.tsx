import { ChangeEvent } from 'react'
import { apiService } from '../../../services/api'
import { RecipeFormData } from '../types'
import { buttonClass, Spinner } from '../../../components/ui/Button'

interface AdditionalDetailsSectionProps {
  formData: RecipeFormData
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void
  onImageFileSelect: (event: ChangeEvent<HTMLInputElement>) => void
  isUploadingImage: boolean
  uploadImageFile: File | null
}

const helperText = [
  'Active prep time',
  'Cooking/baking time',
  'Total recipe time',
  'Leave empty to auto-infer'
]

const AdditionalDetailsSection = ({
  formData,
  onChange,
  onImageFileSelect,
  isUploadingImage,
  uploadImageFile
}: AdditionalDetailsSectionProps) => {
  const timeFields: Array<{
    id: keyof Pick<RecipeFormData, 'prepTimeMinutes' | 'cookTimeMinutes' | 'totalTimeMinutes' | 'servings'>
    label: string
    placeholder: string
    helper: string
  }> = [
    { id: 'prepTimeMinutes', label: 'Prep Time (minutes)', placeholder: '30', helper: helperText[0] },
    { id: 'cookTimeMinutes', label: 'Cook Time (minutes)', placeholder: '25', helper: helperText[1] },
    { id: 'totalTimeMinutes', label: 'Total Time (minutes)', placeholder: '55', helper: helperText[2] },
    { id: 'servings', label: 'Servings', placeholder: '4', helper: helperText[3] }
  ]

  return (
    <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
      <h3 className="font-serif text-heading mb-4 text-stone-900 dark:text-stone-50">
        Additional Details
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        {timeFields.map(field => (
          <div key={field.id}>
            <label htmlFor={field.id} className="block text-sm font-medium mb-1.5 text-stone-800 dark:text-stone-200">
              {field.label}
            </label>
            <input
              type="number"
              id={field.id}
              name={field.id}
              min="1"
              value={formData[field.id] ?? ''}
              onChange={onChange}
              placeholder={field.placeholder}
              className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
              autoComplete="off"
              inputMode="numeric"
            />
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">{field.helper}</p>
          </div>
        ))}
      </div>

      <div>
        <label htmlFor="image" className="block text-sm font-medium mb-1.5 text-stone-800 dark:text-stone-200">
          Image URL
        </label>
        <div className="flex gap-2">
          <input
            type="url"
            id="image"
            name="image"
            value={apiService.constructImageUrl(formData.image || '')}
            onChange={onChange}
            placeholder="https://example.com/my-recipe-image.jpg"
            className="flex-1 px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
          />
          <div className="relative">
            <input
              id="upload-image-file"
              type="file"
              className="hidden"
              accept="image/*"
              onChange={onImageFileSelect}
              disabled={isUploadingImage}
            />
            <button
              type="button"
              onClick={() => document.getElementById('upload-image-file')?.click()}
              disabled={isUploadingImage}
              className={buttonClass({ variant: 'secondary' })}
            >
              {isUploadingImage ? (
                <>
                  <span className="sr-only">Uploading image</span>
                  <Spinner className="size-4" />
                  Uploading...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                  Upload Image
                </>
              )}
            </button>
          </div>
        </div>
        {uploadImageFile && (
          <p className="text-xs text-accent-600 dark:text-accent-400 mt-1">
            Selected: {uploadImageFile.name} ({(uploadImageFile.size / 1024 / 1024).toFixed(1)} MB)
          </p>
        )}
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">Add a URL to an image of your completed recipe or upload a file</p>
      </div>

      <div className="mt-4">
        <label htmlFor="sourceUrl" className="block text-sm font-medium mb-1.5 text-stone-800 dark:text-stone-200">
          Source URL
        </label>
        <input
          type="url"
          id="sourceUrl"
          name="sourceUrl"
          value={formData.sourceUrl || ''}
          onChange={onChange}
          placeholder="https://example.com/original-recipe"
          className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
          inputMode="url"
        />
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">URL of the original recipe or inspiration source</p>
      </div>
    </div>
  )
}

export default AdditionalDetailsSection
