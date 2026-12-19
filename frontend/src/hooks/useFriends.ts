import { useQuery } from '@tanstack/react-query'
import { friendsApi } from '../services/friendsApi'
import { queryKeys } from '../query/keys'

export function useFriends(enabled = true) {
  return useQuery({ queryKey: queryKeys.friendsList, queryFn: friendsApi.list, enabled })
}
