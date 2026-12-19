import type { Visibility } from '../../services/api'

export interface RecipeFormData {
  name: string
  description: string
  ingredients: string
  instructions: string
  prepTimeMinutes?: number
  cookTimeMinutes?: number
  totalTimeMinutes?: number
  servings?: number
  image?: string
  imageSizes?: {
    small: { url: string; width: number; height?: number }
    medium: { url: string; width: number; height?: number }
    large: { url: string; width: number; height?: number }
  }
  sourceUrl?: string
  tags: string[]
  visibility: Visibility
  originalScrapedData?: string
  originalTextInput?: string
  importAdditionalContext?: string
  language: string
}
