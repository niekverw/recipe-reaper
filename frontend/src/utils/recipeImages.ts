import { apiService, Recipe } from '../services/api'
import type { ImageSizes as ResponsiveImageSizes } from './imageUtils'

type RawSize = { url: string; width: number; height?: number; webp?: string }

const mapSize = (size: RawSize) => ({
  url: apiService.constructImageUrl(size.url),
  width: size.width,
  height: size.height ?? Math.round(size.width * 0.75),
  webp: size.webp ? apiService.constructImageUrl(size.webp) : undefined
})

/** Maps recipe image sizes to ResponsiveImage format with API URL construction */
export function mapRecipeImageSizes(imageSizes: NonNullable<Recipe['imageSizes']>): ResponsiveImageSizes {
  return {
    small: mapSize(imageSizes.small),
    medium: mapSize(imageSizes.medium),
    large: mapSize(imageSizes.large)
  }
}

/** Builds image sources for a recipe */
export function buildRecipeImageSources(recipe: Recipe): { src: string; imageSizes?: ResponsiveImageSizes } {
  const imageSizes = recipe.imageSizes ? mapRecipeImageSizes(recipe.imageSizes) : undefined
  const src = imageSizes?.small.url
    ?? (recipe.image ? apiService.constructImageUrl(recipe.image) : '')
  return { src, imageSizes }
}
