import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, buttonClass } from '../components/ui/Button'
import AlertBanner from '../components/AlertBanner'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../contexts/AuthContext'
import { friendsApi, formatMembers } from '../services/friendsApi'
import { isApiError } from '../offline/errors'
import { queryKeys } from '../query/keys'
import { savePendingFriendLink } from '../utils/pendingFriendLink'

/** A household's friend link (`/f/:code`): works signed in or out. */
function FriendLinkPage() {
  const { code = '' } = useParams<{ code: string }>()
  const { user, isLoading: authLoading } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [isConnecting, setIsConnecting] = useState(false)

  const preview = useQuery({
    queryKey: [...queryKeys.friends, 'link', code],
    queryFn: () => friendsApi.previewLink(code),
    retry: false
  })

  const shell = (children: React.ReactNode) => (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-16">
      <div className="rounded-2xl border border-stone-200 bg-surface p-6 text-center dark:border-stone-800 sm:p-8">{children}</div>
    </div>
  )

  if (preview.isLoading || authLoading) {
    return shell(<p role="status" className="text-stone-600 dark:text-stone-400">Loading...</p>)
  }

  if (preview.isError || !preview.data) {
    const missing = isApiError(preview.error) && preview.error.status === 404
    return shell(
      <>
        <h1 className="text-title mb-2 text-stone-900 dark:text-stone-50">
          {missing ? "This link doesn't work" : "Couldn't open this link"}
        </h1>
        <p className="mb-6 text-stone-600 dark:text-stone-400">
          {missing ? 'It may have been copied wrong. Ask your friend to send it again.' : 'Check your connection and try again.'}
        </p>
        {missing
          ? <Link to="/" className={buttonClass({ variant: 'primary' })}>Go to recipes</Link>
          : <Button variant="primary" onClick={() => preview.refetch()}>Try again</Button>}
      </>
    )
  }

  const { household, relationship } = preview.data
  const who = formatMembers(household.members)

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
    navigate('/social?tab=friends', { replace: true })
  }

  const signIn = () => {
    savePendingFriendLink({ code, returnTo: '/social?tab=friends' })
    navigate('/login')
  }

  let body: React.ReactNode
  if (!user) {
    body = <Button variant="primary" size="lg" fullWidth onClick={signIn}>Sign up or sign in to be friends</Button>
  } else if (relationship === 'own') {
    body = (
      <>
        <AlertBanner variant="info" description="This is your own friend link. Share it with people you want to be friends with." className="mb-4 text-left" />
        <Link to="/social?tab=friends" className={buttonClass({ variant: 'primary', size: 'lg', fullWidth: true })}>Go to friends</Link>
      </>
    )
  } else if (relationship === 'friends') {
    body = (
      <>
        <p className="mb-4 text-stone-600 dark:text-stone-400">You're already friends.</p>
        <Link to="/social?tab=friends" className={buttonClass({ variant: 'primary', size: 'lg', fullWidth: true })}>Go to friends</Link>
      </>
    )
  } else {
    body = <Button variant="primary" size="lg" fullWidth loading={isConnecting} onClick={connect}>Become friends</Button>
  }

  return shell(
    <>
      <h1 className="text-title mb-1 break-words text-stone-900 dark:text-stone-50">
        {relationship === 'own' || relationship === 'friends' ? household.name : `${who} wants to be friends`}
      </h1>
      <p className="mb-6 break-words text-stone-600 dark:text-stone-400">
        {relationship === 'own' || relationship === 'friends' ? who : `${household.name}`}
      </p>
      {body}
    </>
  )
}

export default FriendLinkPage
