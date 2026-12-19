import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useConnectFriendLink } from '../hooks/useFriendLink'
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
  const connect = useConnectFriendLink()

  useEffect(() => {
    if (!userId) return
    // Taking it removes it, so this runs once even if the effect runs twice
    const pending = takePendingFriendLink()
    if (!pending) return

    void connect(pending.code).then(() => navigate(pending.returnTo, { replace: true }))
  }, [userId, navigate, connect])

  return null
}

export default PendingFriendLink
