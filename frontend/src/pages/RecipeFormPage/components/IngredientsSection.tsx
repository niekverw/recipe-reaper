import { ChangeEvent } from 'react'
import { INGREDIENTS_PLACEHOLDER } from '../constants/placeholders'
import { RecipeFormData } from '../types'

interface IngredientsSectionProps {
  formData: RecipeFormData
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void
}

const IngredientsSection = ({ formData, onChange }: IngredientsSectionProps) => (
  <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-5 sm:p-6">
    <label
      htmlFor="ingredients"
      className="block font-serif text-heading mb-4 text-stone-900 dark:text-stone-50"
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
        className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-surface text-stone-900 dark:text-stone-50 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-accent-600/20 focus:border-accent-600 dark:focus:ring-accent-400/25 dark:focus:border-accent-400 transition-colors resize-none font-mono text-sm"
      />
      <div className="absolute bottom-2 right-2 text-xs text-stone-500 dark:text-stone-400">
        One item per line • Use *Category Name for sections
      </div>
    </div>
  </div>
)

export default IngredientsSection
