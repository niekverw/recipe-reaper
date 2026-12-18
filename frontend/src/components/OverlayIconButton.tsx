import { memo, type ComponentType, type SVGProps } from 'react'
import { OVERLAY_CIRCLE, OVERLAY_CIRCLE_ICON } from './chipStyles'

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
      className={`${OVERLAY_CIRCLE} before:absolute before:-inset-1 before:content-[''] hover:bg-black/70 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2`}
      aria-label={label}
      title={label}
    >
      <Icon className={OVERLAY_CIRCLE_ICON} />
    </button>
  )
})
