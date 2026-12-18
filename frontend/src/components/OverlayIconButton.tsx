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
      className="p-2 rounded-full bg-black/50 hover:bg-black/60 text-white transition-colors"
      aria-label={label}
      title={label}
    >
      <Icon className="w-5 h-5 text-white" />
    </button>
  )
})
