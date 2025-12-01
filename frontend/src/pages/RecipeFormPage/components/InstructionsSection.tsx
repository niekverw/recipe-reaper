import { ChangeEvent } from 'react'
import { INSTRUCTIONS_PLACEHOLDER } from '../constants/placeholders'
import { RecipeFormData } from '../types'

interface InstructionsSectionProps {
  formData: RecipeFormData
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void
}

const InstructionsSection = ({ formData, onChange }: InstructionsSectionProps) => (
  <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
    <label
      htmlFor="instructions"
      className="block text-lg font-semibold mb-4 text-gray-900 dark:text-white"
    >
      Instructions *
    </label>
    <div className="relative">
      <textarea
        id="instructions"
        name="instructions"
        required
        rows={10}
        value={formData.instructions}
        onChange={onChange}
        placeholder={INSTRUCTIONS_PLACEHOLDER}
        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors resize-none text-sm"
      />
      <div className="absolute bottom-2 right-2 text-xs text-gray-500 dark:text-gray-400">
        Each step on a new line
      </div>
    </div>
  </div>
)

export default InstructionsSection
