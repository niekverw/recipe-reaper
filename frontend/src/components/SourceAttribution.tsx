import { CONTENT } from '../constants/content'
import { META_LINK } from './chipStyles'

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
    return new URL(sourceUrl).host.replace(/^www\./, '')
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
    <span className={className}>
      <span>{CONTENT.recipeDetail.recipeAdaptedFrom} </span>
      <a
        href={sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={META_LINK}
      >
        {getSourceHostname(sourceUrl)}
      </a>
    </span>
  )
}
