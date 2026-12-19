/**
 * Shared tokens for every badge on recipe cards. Visual sizes stay small;
 * touch targets grow via `before:` pseudo-elements.
 *
 * Badge spec: 22px tall, px-1.5/2, 12px/medium, rounded-md, 14px icons.
 */

/** Icon size inside any chip or meta row. */
export const CHIP_ICON = 'h-3.5 w-3.5 shrink-0'

/** Tag chip and "+N" chip share height, padding, type and radius. */
export const TAG_CHIP =
  'inline-flex h-[1.375rem] min-w-0 items-center rounded-md px-2 text-xs font-medium leading-none'
export const TAG_CHIP_TONE = 'bg-stone-100 text-stone-600 dark:bg-white/[0.07] dark:text-stone-300'
export const TAG_CHIP_MORE = 'shrink-0 px-1 tabular-nums text-stone-400 dark:text-stone-500'

/** Quiet inline link in a small grey line (source, tags, "Saved from"). */
export const META_LINK =
  'rounded-sm text-stone-700 underline decoration-stone-300 underline-offset-4 transition-colors hover:decoration-accent-600 dark:text-stone-300 dark:decoration-stone-600 dark:hover:decoration-accent-400'

/** Round overlay button (hover actions on the image). 32px diameter. */
export const OVERLAY_CIRCLE =
  'relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-stone-950/60 text-white ring-1 ring-white/15'
export const OVERLAY_CIRCLE_ICON = 'h-4 w-4'

/** Badge on top of an image (time, servings, privacy). Solid translucent fill (no blur). */
export const IMAGE_BADGE =
  'inline-flex h-[1.375rem] items-center gap-1 rounded-md bg-stone-950/60 px-1.5 text-xs font-medium leading-none tabular-nums text-white'
