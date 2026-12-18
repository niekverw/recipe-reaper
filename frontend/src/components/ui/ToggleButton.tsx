import type { ButtonHTMLAttributes } from 'react'

export type ToggleButtonVariant = 'chip' | 'segment' | 'tab'

interface ToggleButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  active: boolean
  variant?: ToggleButtonVariant
}

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2'

const STYLES: Record<ToggleButtonVariant, { base: string; active: string; inactive: string }> = {
  chip: {
    base: 'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors motion-reduce:transition-none',
    active: 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-900/30 dark:text-blue-200',
    inactive: 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
  },
  segment: {
    base: 'p-2 focus-visible:ring-inset focus-visible:ring-offset-0 transition-colors motion-reduce:transition-none',
    active: 'bg-blue-600 text-white',
    inactive: 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
  },
  tab: {
    base: 'px-4 py-2 text-sm font-medium border-b-2 transition-colors motion-reduce:transition-none',
    active: 'border-blue-600 text-blue-600 dark:text-blue-400',
    inactive: 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
  }
}

export function ToggleButton({ active, variant = 'chip', className = '', ...rest }: ToggleButtonProps) {
  const s = STYLES[variant]
  return (
    <button
      type="button"
      // Tabs are navigation, not pressed-state toggles
      aria-pressed={variant === 'tab' ? undefined : active}
      className={`${s.base} ${RING} ${active ? s.active : s.inactive} ${className}`.trim()}
      {...rest}
    />
  )
}
