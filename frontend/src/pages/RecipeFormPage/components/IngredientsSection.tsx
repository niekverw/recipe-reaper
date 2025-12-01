import { ChangeEvent } from 'react'
import { INGREDIENTS_PLACEHOLDER } from '../constants/placeholders'
import { RecipeFormData } from '../types'

interface IngredientsSectionProps {
  formData: RecipeFormData
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void
}

const IngredientsSection = ({ formData, onChange }: IngredientsSectionProps) => (
  <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
    <label
      htmlFor="ingredients"
      className="block text-lg font-semibold mb-4 text-gray-900 dark:text-white"
    >
      Ingredients *
    </label>
    <div className="relative">
      <textarea
        id="ingredients"
        name="ingredients"
        required
        rows={10}
        value={formData.ingredients}
        onChange={onChange}
        placeholder={INGREDIENTS_PLACEHOLDER}
        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors resize-none font-mono text-sm"
      />
      <div className="absolute bottom-2 right-2 text-xs text-gray-500 dark:text-gray-400">
        One item per line • Use *Category Name for sections
      </div>
    </div>
  </div>
)

export default IngredientsSection
