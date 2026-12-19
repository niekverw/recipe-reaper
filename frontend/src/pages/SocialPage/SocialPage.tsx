import { Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useFriends } from '../../hooks/useFriends'
import { ToggleButton } from '../../components/ui/ToggleButton'
import FeedTab from './components/FeedTab'
import FriendsTab from './components/FriendsTab'

/** The first tab is the default; `?tab=` picks another. */
const TABS = [
  { key: 'feed', label: 'Feed', Component: FeedTab },
  { key: 'friends', label: 'Friends', Component: FriendsTab }
]

function SocialPage() {
  const { user, isLoading } = useAuth()
  const [params, setParams] = useSearchParams()
  const { data: friends } = useFriends(!!user)

  if (isLoading) return null
  if (!user) return <Navigate to="/login" replace />

  const active = TABS.find(t => t.key === params.get('tab')) ?? TABS[0]
  const requests = friends?.incoming.length ?? 0
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-24 sm:py-8">
      <h1 className="sr-only">Social</h1>
      <div role="tablist" aria-label="Social" className="mb-6 flex items-end gap-4 sm:gap-6 border-b border-stone-200 dark:border-stone-800">
        {TABS.map(({ key, label }) => (
          <ToggleButton
            key={key}
            variant="tab"
            role="tab"
            aria-selected={active.key === key}
            active={active.key === key}
            onClick={() => setParams(key === TABS[0].key ? {} : { tab: key })}
          >
            {label}
            {key === 'friends' && requests > 0 && (
              <span className="ml-2 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-600 px-1 align-middle font-sans text-[0.625rem] font-semibold leading-none text-white dark:bg-accent-500">
                <span className="sr-only">, {requests} {requests === 1 ? 'request' : 'requests'}</span>
                <span aria-hidden="true">{requests}</span>
              </span>
            )}
          </ToggleButton>
        ))}
      </div>
      <active.Component />
    </div>
  )
}

export default SocialPage
