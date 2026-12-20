import { useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useToast } from '../components/ui/Toast'
import { friendsApi } from '../services/friendsApi'
import { isApiError } from '../offline/errors'
import { queryKeys } from '../query/keys'
import { useFriendRefresh } from './useFriendRefresh'

/**
 * Connects to a household's friend link and tells the user what happened.
 * Resolves true when you are friends afterwards (including "already friends"), false otherwise.
 * Your own link (400) needs no message.
 */
export function useConnectFriendLink() {
  const { toast } = useToast()
  const { afterFriendChange, adoptHousehold } = useFriendRefresh()

  return useCallback(async (code: string): Promise<boolean> => {
    let ok = false
    try {
      const { friend } = await friendsApi.connectByLink(code)
      toast({ variant: 'success', message: `You and ${friend.householdName} are now friends. Your fates are bound.` })
      ok = true
    } catch (err) {
      if (isApiError(err) && err.status === 409) {
        toast({ variant: 'info', message: "You're already friends" })
        ok = true
      } else if (!(isApiError(err) && err.status === 400)) {
        toast({
          variant: 'error',
          message: isApiError(err) && err.status === 404 ? 'That friend link no longer works' : err instanceof Error ? err.message : "Couldn't add this friend"
        })
      }
    }
    await adoptHousehold()
    await afterFriendChange()
    return ok
  }, [toast, adoptHousehold, afterFriendChange])
}

/** Preview of a friend link, plus a one-tap connect. */
export function useFriendLink(code: string) {
  const connectLink = useConnectFriendLink()
  const [isConnecting, setIsConnecting] = useState(false)

  const preview = useQuery({
    queryKey: [...queryKeys.friends, 'link', code],
    queryFn: () => friendsApi.previewLink(code),
    retry: false
  })

  const connect = async (): Promise<boolean> => {
    if (isConnecting) return false
    setIsConnecting(true)
    try {
      return await connectLink(code)
    } finally {
      setIsConnecting(false)
    }
  }

  return { preview, connect, isConnecting }
}
