import { Button } from '../../../components/ui/Button'
import { useToast } from '../../../components/ui/Toast'
import { friendsApi, type IncomingRequest, type OutgoingRequest, formatMembers } from '../../../services/friendsApi'
import { useFriendRefresh } from '../../../hooks/useFriendRefresh'
import { useBusy } from '../useBusy'

/** Accept/decline and cancel actions shared by the request lists. */
export function useRequestActions() {
  const { afterFriendChange, adoptHousehold } = useFriendRefresh()
  const { toast } = useToast()
  const { isBusy, run } = useBusy()

  const act = (key: string, action: () => Promise<{ message: string }>, success: string | null) =>
    run(key, async () => {
      try {
        await action()
        if (success) toast({ variant: 'success', message: success })
      } catch (err) {
        toast({ variant: 'error', message: err instanceof Error ? err.message : 'Something went wrong' })
      } finally {
        // Also on failure: the request may have changed since the list was loaded
        await adoptHousehold()
        await afterFriendChange()
      }
    })

  return {
    isBusy,
    accept: (id: string, householdName: string) =>
      act(`accept:${id}`, () => friendsApi.accept(id), `You and ${householdName} are now friends. Your fates are bound.`),
    decline: (id: string) => act(`decline:${id}`, () => friendsApi.decline(id), null),
    cancel: (id: string) => act(`cancel:${id}`, () => friendsApi.decline(id), null)
  }
}

const rowClass = 'flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-surface px-3 py-2.5 dark:border-stone-800'

export function IncomingRequests({ requests }: { requests: IncomingRequest[] }) {
  const { isBusy, accept, decline } = useRequestActions()
  return (
    <section aria-labelledby="friend-requests-heading">
      <h2 id="friend-requests-heading" className="mb-2 text-sm font-semibold text-stone-900 dark:text-stone-50">Friend requests</h2>
      <ul className="space-y-2">
        {requests.map(r => {
          const busy = isBusy(`accept:${r.id}`) || isBusy(`decline:${r.id}`)
          return (
            <li key={r.id} className={rowClass}>
              <span className="min-w-0 truncate text-sm text-stone-800 dark:text-stone-100">
                <span className="font-medium">@{r.username}</span> · {r.householdName}
              </span>
              <span className="flex shrink-0 gap-2">
                <Button size="sm" variant="primary" disabled={busy} loading={isBusy(`accept:${r.id}`)}
                  aria-label={`Accept request from @${r.username}`} onClick={() => accept(r.id, r.householdName)}>
                  Accept
                </Button>
                <Button size="sm" disabled={busy} loading={isBusy(`decline:${r.id}`)}
                  aria-label={`Decline request from @${r.username}`} onClick={() => decline(r.id)}>
                  Decline
                </Button>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Collapsed by default: secondary content. */
export function OutgoingRequests({ requests }: { requests: OutgoingRequest[] }) {
  const { isBusy, cancel } = useRequestActions()
  return (
    <details className="group">
      <summary className="cursor-pointer rounded-sm text-sm font-semibold text-stone-900 dark:text-stone-50">
        Sent requests ({requests.length})
      </summary>
      <ul className="mt-2 space-y-2">
        {requests.map(r => (
          <li key={r.id} className={rowClass}>
            <span className="min-w-0 truncate text-sm text-stone-800 dark:text-stone-100">{formatMembers(r.members)}</span>
            <Button size="sm" disabled={isBusy(`cancel:${r.id}`)} loading={isBusy(`cancel:${r.id}`)}
              aria-label={`Cancel request to ${formatMembers(r.members)}`} onClick={() => cancel(r.id)}>
              Cancel
            </Button>
          </li>
        ))}
      </ul>
    </details>
  )
}
