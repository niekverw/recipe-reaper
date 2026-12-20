import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AlertBanner from './AlertBanner'
import { Button } from './ui/Button'
import { useAuth } from '../contexts/AuthContext'
import { useFriendLink } from '../hooks/useFriendLink'
import { formatMembers } from '../services/friendsApi'
import { savePendingFriendLink } from '../utils/pendingFriendLink'

interface Props {
  /** Friend code from the recipe link (`?f=`) */
  code: string
  /** Where to come back to after signing in, e.g. `/recipe/abc` */
  returnTo: string
}

/**
 * Shown on a recipe opened from someone's share link: invites visitors to sign up
 * or to add the sharer as a friend. Hidden for own household, friends, broken codes,
 * and after it is dismissed.
 */
export function FriendLinkBanner({ code, returnTo }: Props) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [dismissed, setDismissed] = useState(false)
  const { preview, connect, isConnecting: isAdding } = useFriendLink(code)

  if (dismissed || !preview.data) return null
  const { household, relationship } = preview.data
  if (relationship === 'own' || relationship === 'friends') return null
  const who = `${formatMembers(household.members)} · ${household.name}`

  const add = async () => {
    if (await connect()) setDismissed(true)
  }

  const signUp = () => {
    savePendingFriendLink({ code, returnTo })
    navigate('/login')
  }

  return (
    <AlertBanner
      className="mb-4"
      variant="info"
      description={user ? <>Hungry for more? Add <strong>{who}</strong> as a friend.</> : <>Sign up to save this recipe and be friends with <strong>{who}</strong>.</>}
      onDismiss={() => setDismissed(true)}
      actions={user
        ? <Button size="sm" variant="primary" loading={isAdding} onClick={add}>Add as friend</Button>
        : <Button size="sm" variant="primary" onClick={signUp}>Sign up or sign in</Button>}
    />
  )
}
