import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '../query/keys'
import { useAuth } from '../contexts/AuthContext'

/**
 * Helpers for after a friend action.
 * - `afterFriendChange`: friends, the feed, recipe lists and tags all depend on who your friends are, and
 *   your household's friend code changes when you remove a friend, so refresh them all.
 * - `adoptHousehold`: friend actions can make the server create a household for someone who has none;
 *   reload the user so the app notices (no-op when there is a household already).
 */
export function useFriendRefresh() {
  const queryClient = useQueryClient()
  const { user, refreshUser } = useAuth()
  const hasHousehold = !!user?.householdId

  const afterFriendChange = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.friends }),
      queryClient.invalidateQueries({ queryKey: queryKeys.recipes }),
      queryClient.invalidateQueries({ queryKey: ['tags'] })
    ])
  }, [queryClient])

  const adoptHousehold = useCallback(async () => {
    if (!hasHousehold) await refreshUser()
  }, [hasHousehold, refreshUser])

  return { afterFriendChange, adoptHousehold }
}
