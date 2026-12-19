import type { ButtonHTMLAttributes } from 'react'

export type ToggleButtonVariant = 'chip' | 'segment' | 'tab'

interface ToggleButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  active: boolean
  variant?: ToggleButtonVariant
}

const STYLES: Record<ToggleButtonVariant, { base: string; active: string; inactive: string }> = {
  // Filter toggles: same 36/40px height as Button; "on" is a quiet accent tint, not a solid fill
  chip: {
    base: 'inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium ring-1 ring-inset transition-[background-color,color,box-shadow,transform] active:translate-y-px pointer-coarse:h-10 motion-reduce:transition-none motion-reduce:active:translate-y-0 [&_svg]:size-4 [&_svg]:shrink-0',
    active: 'bg-accent-50 text-accent-800 ring-accent-300 dark:bg-accent-500/15 dark:text-accent-200 dark:ring-accent-500/40',
    inactive: 'bg-surface text-stone-700 ring-stone-300 hover:bg-stone-50 hover:ring-stone-400 dark:text-stone-300 dark:ring-stone-700 dark:hover:bg-stone-800 dark:hover:ring-stone-600'
  },
  // Segmented control item; wrap in a `rounded-lg p-0.5 ring-1` group
  segment: {
    base: 'inline-flex size-8 items-center justify-center rounded-md transition-colors pointer-coarse:size-9 motion-reduce:transition-none [&_svg]:size-4',
    active: 'bg-stone-900 text-stone-50 dark:bg-stone-100 dark:text-stone-900',
    inactive: 'text-stone-500 hover:bg-stone-900/[0.05] hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/[0.07] dark:hover:text-stone-100'
  },
  // Editorial section tabs: serif words, accent rule under the active one
  tab: {
    base: '-mb-px whitespace-nowrap border-b-2 px-0.5 pb-2 pt-1 font-serif text-xl font-semibold min-[400px]:text-2xl tracking-tight transition-colors motion-reduce:transition-none sm:text-[1.75rem]',
    active: 'border-accent-600 text-stone-900 dark:border-accent-400 dark:text-stone-50',
    inactive: 'border-transparent text-stone-400 hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-200'
  }
}

export function ToggleButton({ active, variant = 'chip', className = '', ...rest }: ToggleButtonProps) {
  const s = STYLES[variant]
  return (
    <button
      type="button"
      // Tabs are navigation, not pressed-state toggles
      aria-pressed={variant === 'tab' ? undefined : active}
      className={`${s.base} ${active ? s.active : s.inactive} ${className}`.trim()}
      {...rest}
    />
  )
}
