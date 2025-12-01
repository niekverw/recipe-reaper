import { ChangeEvent } from 'react'
import { SUPPORTED_LANGUAGES } from '../../../constants/languages'
import { RecipeFormData } from '../types'
import LoadingSpinner from './LoadingSpinner'

interface BasicInfoSectionProps {
  formData: RecipeFormData
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void
  nameExists: boolean
  isCheckingName: boolean
}

const BasicInfoSection = ({ formData, onChange, nameExists, isCheckingName }: BasicInfoSectionProps) => (
  <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
    <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-white">
      Basic Information
    </h2>

    <div className="space-y-4">
      <div>
        <label htmlFor="name" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
          Recipe Name *
        </label>
        <div className="relative">
          <input
            type="text"
            id="name"
            name="name"
            required
            value={formData.name}
            onChange={onChange}
            placeholder="Enter recipe name"
            className={`w-full px-3 py-2 border rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors ${
              nameExists ? 'border-yellow-300 dark:border-yellow-600' : 'border-gray-300 dark:border-gray-600'
            }`}
            inputMode="text"
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck="false"
          />
          {isCheckingName && (
            <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
              <LoadingSpinner colorClass="border-gray-300" borderWidth={2} />
            </div>
          )}
        </div>
        {nameExists && (
          <p className="text-xs text-yellow-600 dark:text-yellow-400 mt-1">
            A public recipe with this name already exists
          </p>
        )}
      </div>

      <div>
        <label htmlFor="description" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
          Description *
        </label>
        <textarea
          id="description"
          name="description"
          required
          rows={5}
          value={formData.description}
          onChange={onChange}
          placeholder="Brief description of your recipe"
          className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors resize-none"
        />
      </div>

      <div>
        <label htmlFor="language" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
          Recipe Language *
        </label>
        <select
          id="language"
          name="language"
          required
          value={formData.language}
          onChange={onChange}
          className="w-full rounded-lg border border-gray-200/50 bg-white/80 px-3 py-2 text-gray-900 shadow-sm transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 appearance-none dark:border-white/10 dark:bg-white/5 dark:text-gray-100 dark:focus:border-blue-400"
        >
          {SUPPORTED_LANGUAGES.map(language => (
            <option key={language.code} value={language.code}>
              {language.name} ({language.nativeName})
            </option>
          ))}
        </select>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1"></p>
      </div>
    </div>
  </div>
)

export default BasicInfoSection
