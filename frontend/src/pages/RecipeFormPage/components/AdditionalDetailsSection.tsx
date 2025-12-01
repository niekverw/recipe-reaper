import { ChangeEvent } from 'react'
import { apiService } from '../../../services/api'
import { RecipeFormData } from '../types'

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
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
      <h3 className="text-lg font-semibold mb-4 text-gray-900 dark:text-white">
        Additional Details
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        {timeFields.map(field => (
          <div key={field.id}>
            <label htmlFor={field.id} className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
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
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
              autoComplete="off"
              inputMode="numeric"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{field.helper}</p>
          </div>
        ))}
      </div>

      <div>
        <label htmlFor="image" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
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
            className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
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
              className="inline-flex items-center gap-2 px-4 py-2 bg-gray-600 hover:bg-gray-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors duration-200 whitespace-nowrap"
            >
              {isUploadingImage ? (
                <>
                  <span className="sr-only">Uploading image</span>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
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
          <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
            Selected: {uploadImageFile.name} ({(uploadImageFile.size / 1024 / 1024).toFixed(1)} MB)
          </p>
        )}
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Add a URL to an image of your completed recipe or upload a file</p>
      </div>

      <div className="mt-4">
        <label htmlFor="sourceUrl" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
          Source URL
        </label>
        <input
          type="url"
          id="sourceUrl"
          name="sourceUrl"
          value={formData.sourceUrl || ''}
          onChange={onChange}
          placeholder="https://example.com/original-recipe"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
          inputMode="url"
        />
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">URL of the original recipe or inspiration source</p>
      </div>
    </div>
  )
}

export default AdditionalDetailsSection
