import { Link } from 'react-router-dom'
import { ChevronRightIcon, PencilIcon, UserMinusIcon } from '@heroicons/react/24/outline'
import { Button } from '../../../components/ui/Button'
import { OneItemMenu } from '../../../components/ui/OneItemMenu'
import AlertBanner from '../../../components/AlertBanner'
import { OFFLINE_SOCIAL, useOptionalOffline } from '../../../contexts/OfflineContext'
import { useAuth } from '../../../contexts/AuthContext'
import { useFriends } from '../../../hooks/useFriends'
import { formatMembers } from '../../../services/friendsApi'
import { AddFriends, Suggestions } from './AddFriends'
import { useRemoveFriend } from '../useRemoveFriend'
import { IncomingRequests, OutgoingRequests } from './FriendRequests'

function FriendsTab() {
  const { user } = useAuth()
  const { data, isLoading, isError, error, refetch } = useFriends()
  const removeFriend = useRemoveFriend()
  const isOnline = useOptionalOffline()?.isOnline ?? true

  if (!isOnline && !data) return <AlertBanner variant="info" description={OFFLINE_SOCIAL} />

  return (
    <div className="space-y-6">
      <p className="text-sm text-stone-700 dark:text-stone-300">
        You're <strong className="font-semibold text-stone-900 dark:text-stone-50">@{user?.username}</strong>{' '}
        <Link
          to="/settings#username"
          aria-label="Change your username"
          title="Change your username"
          className="inline-flex size-6 items-center justify-center rounded-md align-middle text-stone-500 hover:bg-stone-900/[0.05] hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/[0.07] dark:hover:text-stone-50"
        >
          <PencilIcon className="size-4" aria-hidden="true" />
        </Link>
      </p>

      {isLoading ? (
        <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Summoning your friends…</p>
      ) : isError || !data ? (
        <AlertBanner
          variant="error"
          description={error instanceof Error ? error.message : "Couldn't load your friends"}
          actions={<Button size="sm" onClick={() => refetch()}>Try again</Button>}
        />
      ) : (
        <>
          {data.incoming.length > 0 && <IncomingRequests requests={data.incoming} />}

          {data.friends.length > 0 && (
            <section aria-labelledby="friends-heading">
              <h2 id="friends-heading" className="mb-2 text-sm font-semibold text-stone-900 dark:text-stone-50">Friends</h2>
              <ul className="space-y-2">
                {data.friends.map(f => (
                  <li key={f.householdId} className="relative flex items-center gap-1 rounded-xl border border-stone-200 bg-surface hover:border-stone-300 dark:border-stone-800 dark:hover:border-stone-700">
                    {/* The link covers the row; the menu sits beside it, not inside it */}
                    <Link
                      to={`/social/friends/${f.householdId}`}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-xl py-3 pl-3"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-stone-900 dark:text-stone-50">{f.householdName}</span>
                        <span className="block truncate text-xs text-stone-500 dark:text-stone-400">{formatMembers(f.members)}</span>
                      </span>
                      <ChevronRightIcon className="size-4 shrink-0 text-stone-400" aria-hidden="true" />
                    </Link>
                    <div className="pr-1">
                      <OneItemMenu label={`Friend actions for ${f.householdName}`} itemLabel="Remove friend" itemIcon={UserMinusIcon}
                        size="sm" onSelect={() => void removeFriend.remove(f.householdId, f.householdName)} busy={removeFriend.isBusy(f.householdId)} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <AddFriends />

      {data && data.outgoing.length > 0 && <OutgoingRequests requests={data.outgoing} />}
      {data && <Suggestions />}
    </div>
  )
}

export default FriendsTab
