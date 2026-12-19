import { CONTENT } from '../constants/content'

export interface SourceAttributionProps {
  sourceUrl: string | null | undefined
  className?: string
}

/**
 * Helper function to extract hostname from URL
 */
function getSourceHostname(sourceUrl?: string | null): string {
  if (!sourceUrl) {
    return ''
  }

  try {
    return new URL(sourceUrl).host
  } catch {
    const sanitized = sourceUrl.replace(/^https?:\/\//, '').split('/')[0]
    return sanitized || sourceUrl
  }
}

/**
 * Reusable component for displaying recipe source attribution
 * Shows "Recipe adapted from [hostname]" with a clickable link
 */
export function SourceAttribution({ sourceUrl, className = '' }: SourceAttributionProps) {
  if (!sourceUrl) {
    return null
  }

  return (
    <p className={`text-sm text-stone-500 dark:text-stone-400 ${className}`}>
      <span>{CONTENT.recipeDetail.recipeAdaptedFrom} </span>
      <a
        href={sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="text-accent-600 underline decoration-accent-300 underline-offset-4 transition-colors hover:decoration-accent-600 dark:text-accent-400 dark:decoration-accent-700 dark:hover:decoration-accent-400"
      >
        {getSourceHostname(sourceUrl)}
      </a>
    </p>
  )
}
