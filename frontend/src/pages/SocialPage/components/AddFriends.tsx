import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ShareIcon } from '@heroicons/react/24/outline'
import { Button } from '../../../components/ui/Button'
import { useToast } from '../../../components/ui/Toast'
import { FIELD, FIELD_H } from '../../../components/ui/fieldStyles'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useFriendRefresh } from '../../../hooks/useFriendRefresh'
import { friendsApi } from '../../../services/friendsApi'
import { queryKeys } from '../../../query/keys'
import { useBusy } from '../useBusy'
import { useInviteFriends } from '../useInviteFriends'
import { useRequestActions } from './FriendRequests'

const MIN_QUERY = 2

/** Send a friend request by username; shared by search results and suggestions. */
function useAddFriend() {
  const { afterFriendChange, adoptHousehold } = useFriendRefresh()
  const { toast } = useToast()
  const { isBusy, run } = useBusy()

  const add = (username: string) =>
    run(`add:${username}`, async () => {
      try {
        await friendsApi.sendRequest(username)
        toast({ variant: 'success', message: `Request sent to @${username}` })
      } catch (err) {
        toast({ variant: 'error', message: err instanceof Error ? err.message : "Couldn't send the request" })
      } finally {
        await adoptHousehold()
        await afterFriendChange()
      }
    })

  return { add, isAdding: (username: string) => isBusy(`add:${username}`) }
}

const rowClass = 'flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-surface px-3 py-2.5 dark:border-stone-800'

export function AddFriends() {
  const [text, setText] = useState('')
  const query = useDebouncedValue(text.trim().replace(/^@/, ''), 300)
  const { invite, isInviting } = useInviteFriends()
  const { add, isAdding } = useAddFriend()
  const { accept, isBusy } = useRequestActions()
  const searching = query.length >= MIN_QUERY

  const search = useQuery({
    queryKey: queryKeys.friendSearch(query),
    queryFn: () => friendsApi.search(query),
    enabled: searching
  })

  return (
    <section aria-labelledby="add-friends-heading">
      <h2 id="add-friends-heading" className="mb-2 text-sm font-semibold text-stone-900 dark:text-stone-50">Add souls</h2>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[10rem] flex-1">
          <label htmlFor="friend-search" className="sr-only">Search by username</label>
          <input
            id="friend-search"
            type="search"
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Search by @username"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={`${FIELD} ${FIELD_H}`}
          />
        </div>
        <Button icon={ShareIcon} loading={isInviting} onClick={invite}>Share invite link</Button>
      </div>

      {searching && (
        <div className="mt-3" aria-live="polite">
          {search.isError ? (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">Search failed. Try again.</p>
          ) : search.data && search.data.length === 0 ? (
            <p className="text-sm text-stone-600 dark:text-stone-400">No soul by that name. Check the spelling of their @username.</p>
          ) : (
            <ul className="space-y-2">
              {search.data?.map(r => (
                <li key={r.username} className={rowClass}>
                  <span className="min-w-0 truncate text-sm font-medium text-stone-800 dark:text-stone-100">@{r.username}</span>
                  {r.status === 'outgoing' ? (
                    <span className="text-sm text-stone-500 dark:text-stone-400">Request sent</span>
                  ) : r.status === 'incoming' && r.requestId ? (
                    <Button size="sm" variant="primary" loading={isBusy(`accept:${r.requestId}`)}
                      aria-label={`Accept request from @${r.username}`} onClick={() => accept(r.requestId!, `@${r.username}`)}>
                      Accept
                    </Button>
                  ) : (
                    <Button size="sm" variant="primary" loading={isAdding(r.username)}
                      aria-label={`Add @${r.username} as a friend`} onClick={() => add(r.username)}>
                      Add
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

const MAX_SUGGESTIONS = 3

export function Suggestions() {
  const { add, isAdding } = useAddFriend()
  const { data } = useQuery({ queryKey: queryKeys.friendSuggestions, queryFn: friendsApi.suggestions })
  const suggestions = data?.slice(0, MAX_SUGGESTIONS) ?? []
  if (suggestions.length === 0) return null

  return (
    <section aria-labelledby="suggestions-heading">
      <h2 id="suggestions-heading" className="mb-2 text-sm font-semibold text-stone-900 dark:text-stone-50">Souls you may know</h2>
      <ul className="space-y-2">
        {suggestions.map(s => (
          <li key={s.username} className={rowClass}>
            <span className="min-w-0 truncate text-sm text-stone-800 dark:text-stone-100">
              <span className="font-medium">@{s.username}</span>
              <span className="text-stone-500 dark:text-stone-400"> · friends with {s.viaHouseholdName}</span>
            </span>
            <Button size="sm" variant="primary" loading={isAdding(s.username)}
              aria-label={`Add @${s.username} as a friend`} onClick={() => add(s.username)}>
              Add
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
