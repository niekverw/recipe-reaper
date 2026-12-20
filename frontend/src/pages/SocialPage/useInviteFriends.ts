import { useCallback, useState } from 'react'
import { friendsApi } from '../../services/friendsApi'
import { useToast } from '../../components/ui/Toast'
import { useFriendRefresh } from '../../hooks/useFriendRefresh'

const SHARE_TEXT = "You've been summoned to Recipe Reaper 💀🍲"

/**
 * Shares the household's friend link: the phone share sheet when there is one,
 * otherwise copies the link. Reusable for any "Invite friends" button.
 */
export function useInviteFriends() {
  const { toast } = useToast()
  const { adoptHousehold } = useFriendRefresh()
  const [isInviting, setIsInviting] = useState(false)

  const invite = useCallback(async () => {
    if (isInviting) return
    setIsInviting(true)
    try {
      const { link } = await friendsApi.getCode()
      await adoptHousehold()
      const useShareSheet = typeof navigator.share === 'function' &&
        (window.matchMedia?.('(pointer: coarse)').matches ?? false)
      if (useShareSheet) {
        try {
          await navigator.share({ text: SHARE_TEXT, url: link })
          return
        } catch (err) {
          // Closing the share sheet is not an error
          if (err instanceof DOMException && err.name === 'AbortError') return
          // Otherwise (e.g. the browser wants a fresher tap) fall back to copying
        }
      }
      await navigator.clipboard.writeText(`${SHARE_TEXT} ${link}`)
      toast({ variant: 'success', message: 'Invite link copied. Choose your victims wisely.' })
    } catch (err) {
      toast({ variant: 'error', message: err instanceof Error && !(err instanceof DOMException) ? err.message : "Couldn't copy the link" })
    } finally {
      setIsInviting(false)
    }
  }, [isInviting, toast, adoptHousehold])

  return { invite, isInviting }
}
