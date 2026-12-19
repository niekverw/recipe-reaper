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
  <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
    <h2 className="text-lg font-semibold mb-4 text-stone-900 dark:text-stone-50">
      Basic Information
    </h2>

    <div className="space-y-4">
      <div>
        <label htmlFor="name" className="block text-sm font-medium mb-1.5 text-stone-800 dark:text-stone-200">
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
            className={`w-full px-3 py-2 border rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors ${
              nameExists ? 'border-yellow-300 dark:border-yellow-600' : 'border-stone-300 dark:border-stone-700'
            }`}
            inputMode="text"
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck="false"
          />
          {isCheckingName && (
            <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
              <LoadingSpinner colorClass="border-stone-300" borderWidth={2} />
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
        <label htmlFor="description" className="block text-sm font-medium mb-1.5 text-stone-800 dark:text-stone-200">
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
          className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors resize-none"
        />
      </div>

      <div>
        <label htmlFor="language" className="block text-sm font-medium mb-1.5 text-stone-800 dark:text-stone-200">
          Recipe Language *
        </label>
        <select
          id="language"
          name="language"
          required
          value={formData.language}
          onChange={onChange}
          className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors"
        >
          {SUPPORTED_LANGUAGES.map(language => (
            <option key={language.code} value={language.code}>
              {language.name} ({language.nativeName})
            </option>
          ))}
        </select>
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-1"></p>
      </div>
    </div>
  </div>
)

export default BasicInfoSection
