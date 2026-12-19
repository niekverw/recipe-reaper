import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from './ui/Button'
import { useToast } from './ui/Toast'
import { useAuth } from '../contexts/AuthContext'
import { friendsApi, formatMembers } from '../services/friendsApi'
import { isApiError } from '../offline/errors'
import { queryKeys } from '../query/keys'
import { savePendingFriendLink } from '../utils/pendingFriendLink'

interface Props {
  /** Friend code from the recipe link (`?f=`) */
  code: string
  /** Where to come back to after signing in, e.g. `/recipe/abc?f=code` */
  returnTo: string
  /** Called after the visitor became friends, so the recipe can be loaded again */
  onConnected: () => void
  /** Shown instead when the code is unknown or the visitor is already in or friends with that household */
  fallback: ReactNode
}

/**
 * Shown when the server says a Friends recipe was shared with this friend link (`?f=`) and the visitor is not
 * a friend yet: who shared it, and a way to become friends. The recipe itself is only loaded after the
 * friendship exists.
 */
export function FriendRecipeTeaser({ code, returnTo, onConnected, fallback }: Props) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [isConnecting, setIsConnecting] = useState(false)

  const preview = useQuery({
    queryKey: [...queryKeys.friends, 'link', code],
    queryFn: () => friendsApi.previewLink(code),
    retry: false
  })

  if (preview.isLoading) {
    return <p role="status" className="px-4 py-20 text-center text-stone-600 dark:text-stone-400">Loading...</p>
  }
  if (!preview.data || preview.data.relationship === 'own' || preview.data.relationship === 'friends') {
    return <>{fallback}</>
  }

  const { household } = preview.data
  const who = `${formatMembers(household.members)} · ${household.name}`

  const connect = async () => {
    if (isConnecting) return
    setIsConnecting(true)
    try {
      await friendsApi.connectByLink(code)
      toast({ variant: 'success', message: `You and ${household.name} are now friends` })
    } catch (err) {
      // 409 = already friends: carry on as if it worked
      if (!(isApiError(err) && err.status === 409)) {
        toast({ variant: 'error', message: err instanceof Error ? err.message : "Couldn't add this friend" })
        setIsConnecting(false)
        return
      }
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.friends })
    setIsConnecting(false)
    onConnected()
  }

  const signIn = () => {
    savePendingFriendLink({ code, returnTo })
    navigate('/login')
  }

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-16">
      <div className="rounded-2xl border border-stone-200 bg-surface p-6 text-center dark:border-stone-800 sm:p-8">
        <h1 className="text-title mb-1 break-words text-stone-900 dark:text-stone-50">{who}</h1>
        <p className="mb-6 text-stone-600 dark:text-stone-400">
          shared a recipe with you. {user ? 'Become friends to see it.' : 'Sign up to see it.'}
        </p>
        {user
          ? <Button variant="primary" size="lg" fullWidth loading={isConnecting} onClick={connect}>Become friends</Button>
          : <Button variant="primary" size="lg" fullWidth onClick={signIn}>Sign up or sign in</Button>}
      </div>
    </div>
  )
}
