import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from './ui/Toast'
import { friendsApi } from '../services/friendsApi'
import { isApiError } from '../offline/errors'
import { queryKeys } from '../query/keys'
import { takePendingFriendLink } from '../utils/pendingFriendLink'

/**
 * Finishes a friend link opened while signed out: once the visitor is signed in
 * (password, sign-up or Google), connect the households and go back to where they were.
 * Renders nothing. Mounted once in App.
 */
function PendingFriendLink() {
  const { user } = useAuth()
  const userId = user?.id
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()

  useEffect(() => {
    if (!userId) return
    // Taking it removes it, so this runs once even if the effect runs twice
    const pending = takePendingFriendLink()
    if (!pending) return

    void (async () => {
      try {
        const { friend } = await friendsApi.connectByLink(pending.code)
        toast({ variant: 'success', message: `You and ${friend.householdName} are now friends` })
      } catch (err) {
        if (isApiError(err) && err.status === 409) {
          toast({ variant: 'info', message: "You're already friends" })
        } else if (isApiError(err) && err.status === 400) {
          // Own link: nothing to do
        } else {
          toast({ variant: 'error', message: isApiError(err) && err.status === 404 ? 'That friend link no longer works' : "Couldn't add your friend. Open the link again to retry." })
        }
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.friends })
      navigate(pending.returnTo, { replace: true })
    })()
  }, [userId, navigate, queryClient, toast])

  return null
}

export default PendingFriendLink
