import { useQueryClient } from '@tanstack/react-query'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { useToast } from '../../components/ui/Toast'
import { useAuth } from '../../contexts/AuthContext'
import { useFriendRefresh } from '../../hooks/useFriendRefresh'
import { friendsApi } from '../../services/friendsApi'
import { queryKeys } from '../../query/keys'
import { useBusy } from './useBusy'

/**
 * Removing a friend household: confirmation, request, cache refresh (including the friend code, which changes)
 * and a toast. Shared by the friend's page (which then leaves) and the friends list (which stays).
 */
export function useRemoveFriend() {
  const queryClient = useQueryClient()
  const { afterFriendChange } = useFriendRefresh()
  const { household } = useAuth()
  const confirm = useConfirm()
  const { toast } = useToast()
  const { isBusy, run } = useBusy()

  const remove = async (householdId: string, name: string, onRemoved?: () => void) => {
    const housemates = (household?.members?.length ?? 0) > 1 ? ' This also applies to your housemates.' : ''
    const ok = await confirm({
      title: `Remove ${name} as a friend?`,
      description: `You won't see each other's Friends recipes anymore.${housemates}`,
      confirmLabel: 'Remove',
      tone: 'danger'
    })
    if (!ok) return
    await run(householdId, async () => {
      try {
        await friendsApi.unfriend(householdId)
        queryClient.removeQueries({ queryKey: queryKeys.friendRecipes(householdId) })
        await afterFriendChange()
        toast({ variant: 'success', message: `Removed ${name}. They've been banished.` })
        onRemoved?.()
      } catch (err) {
        toast({ variant: 'error', message: err instanceof Error ? err.message : "Couldn't remove this friend" })
      }
    })
  }

  return { remove, isBusy }
}
