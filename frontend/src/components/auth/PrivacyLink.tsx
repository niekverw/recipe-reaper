import { Link } from 'react-router-dom'
import { textLinkClass } from './formStyles'

/** Small, muted link to the privacy page for auth screens and the About page. */
function PrivacyLink({ className = '' }: { className?: string }) {
  return (
    <p className={`text-center text-xs text-stone-500 dark:text-stone-400 ${className}`.trim()}>
      <Link to="/privacy" className={textLinkClass}>Privacy: what we store and why</Link>
    </p>
  )
}

export default PrivacyLink
