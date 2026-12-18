import { memo, type ComponentType, type SVGProps } from 'react'

export interface OverlayIconButtonProps {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  label: string
  onClick: () => void
}

/** Round translucent icon button for use inside clickable cards (stops link navigation). */
export const OverlayIconButton = memo(function OverlayIconButton({ icon: Icon, label, onClick }: OverlayIconButtonProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClick()
      }}
      className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full bg-black/60 hover:bg-black/70 ring-1 ring-white/20 text-white transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
      aria-label={label}
      title={label}
    >
      <Icon className="w-5 h-5 text-white" />
    </button>
  )
})
