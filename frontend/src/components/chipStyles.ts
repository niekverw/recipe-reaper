/**
 * Shared tokens for every badge on recipe cards. Visual sizes stay small;
 * touch targets grow via `before:` pseudo-elements.
 *
 * Badge spec: 24px tall, px-2, 12px/medium, rounded-md, 14px icons.
 */

/** Icon size inside any chip or meta row. */
export const CHIP_ICON = 'h-3.5 w-3.5 shrink-0'

/** Tag chip and "+N" chip share height, padding, type and radius. */
export const TAG_CHIP =
  'inline-flex h-6 min-w-0 items-center rounded-md px-2 text-xs font-medium leading-none'
export const TAG_CHIP_TONE = 'bg-gray-100 text-gray-700 dark:bg-gray-700/60 dark:text-gray-200'
export const TAG_CHIP_MORE = 'shrink-0 text-gray-500 ring-1 ring-inset ring-gray-200 dark:text-gray-400 dark:ring-gray-600'

/** Round overlay button (hover actions on the image). 32px diameter. */
export const OVERLAY_CIRCLE =
  'relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/20'
export const OVERLAY_CIRCLE_ICON = 'h-4 w-4'

/** Badge on top of an image (time, servings, privacy). Same 24px / 12px / rounded-md spec as tags, solid dark fill (no blur). */
export const IMAGE_BADGE =
  'inline-flex h-6 items-center gap-1 rounded-md bg-black/65 px-2 text-xs font-medium leading-none tabular-nums text-white ring-1 ring-white/15'
