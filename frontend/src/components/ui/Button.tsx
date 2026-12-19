import { forwardRef, type ButtonHTMLAttributes, type ComponentType, type ReactNode, type SVGProps } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'danger-ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

const BASE =
  'relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-medium ' +
  'transition-[background-color,color,box-shadow,transform] duration-150 ease-out active:translate-y-px ' +
  'motion-reduce:transition-none motion-reduce:active:translate-y-0 ' +
  'disabled:pointer-events-none disabled:opacity-45 aria-disabled:opacity-45 ' +
  '[&_svg]:shrink-0'

const VARIANTS: Record<ButtonVariant, string> = {
  // Ink on paper; inverts in dark mode
  primary:
    'bg-stone-900 text-stone-50 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] hover:bg-stone-800 ' +
    'dark:bg-stone-100 dark:text-stone-900 dark:shadow-none dark:hover:bg-white',
  secondary:
    'bg-surface text-stone-800 ring-1 ring-inset ring-stone-300 hover:bg-stone-50 hover:ring-stone-400 ' +
    'dark:text-stone-100 dark:ring-stone-700 dark:hover:bg-stone-800 dark:hover:ring-stone-600',
  ghost:
    'text-stone-600 hover:bg-stone-900/[0.05] hover:text-stone-900 ' +
    'dark:text-stone-300 dark:hover:bg-white/[0.07] dark:hover:text-stone-50',
  destructive:
    'bg-red-700 text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-700',
  'danger-ghost':
    'text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10',
}

// Heights: sm 32 / md 36 / lg 44. On touch screens sm and md grow to 40.
const SIZES: Record<ButtonSize, { text: string; icon: string; svg: string }> = {
  sm: { text: 'h-8 rounded-md px-2.5 text-[0.8125rem] pointer-coarse:h-10 pointer-coarse:px-3', icon: 'size-8 rounded-md pointer-coarse:size-10', svg: '[&_svg]:size-4' },
  md: { text: 'h-9 rounded-lg px-3.5 text-sm pointer-coarse:h-10', icon: 'size-9 rounded-lg pointer-coarse:size-10', svg: '[&_svg]:size-[1.125rem]' },
  lg: { text: 'h-11 rounded-lg px-5 text-[0.9375rem]', icon: 'size-11 rounded-lg', svg: '[&_svg]:size-5' },
}

export interface ButtonStyleOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  iconOnly?: boolean
  fullWidth?: boolean
  className?: string
}

/** Class string for anything that should look like a button (also used for <Link>). */
export function buttonClass({ variant = 'secondary', size = 'md', iconOnly = false, fullWidth = false, className = '' }: ButtonStyleOptions = {}) {
  const s = SIZES[size]
  return [BASE, VARIANTS[variant], iconOnly ? s.icon : s.text, s.svg, fullWidth ? 'w-full' : '', className]
    .filter(Boolean)
    .join(' ')
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, Omit<ButtonStyleOptions, 'iconOnly' | 'className'> {
  /** Leading icon component (heroicons). */
  icon?: ComponentType<SVGProps<SVGSVGElement>>
  /** Shows a spinner instead of the icon and disables the button. */
  loading?: boolean
  children?: ReactNode
}

export const Spinner = ({ className = '' }: { className?: string }) => (
  <svg className={`animate-spin motion-reduce:animate-none ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
)

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, fullWidth, icon: Icon, loading = false, disabled, className, type = 'button', children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, fullWidth, className })}
      {...rest}
    >
      {loading ? <Spinner /> : Icon ? <Icon aria-hidden="true" /> : null}
      {children}
    </button>
  )
})

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>, Omit<ButtonStyleOptions, 'iconOnly' | 'fullWidth' | 'className'> {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  /** Accessible name; also shown as tooltip. */
  label: string
}

/** Square icon-only button. `label` is required for screen readers. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, variant = 'ghost', size, className, type = 'button', title, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      className={buttonClass({ variant, size, iconOnly: true, className })}
      {...rest}
    >
      <Icon aria-hidden="true" />
    </button>
  )
})
