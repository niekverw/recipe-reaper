import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button, buttonClass } from '../components/ui/Button'
import AlertBanner from '../components/AlertBanner'
import { useAuth } from '../contexts/AuthContext'
import { useFriendLink } from '../hooks/useFriendLink'
import { formatMembers } from '../services/friendsApi'
import { isApiError } from '../offline/errors'
import { savePendingFriendLink } from '../utils/pendingFriendLink'

/** A household's friend link (`/f/:code`): works signed in or out. */
function FriendLinkPage() {
  const { code = '' } = useParams<{ code: string }>()
  const { user, isLoading: authLoading } = useAuth()
  const navigate = useNavigate()
  const { preview, connect: connectLink, isConnecting } = useFriendLink(code)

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
          {missing ? "This summons has crumbled" : "Couldn't open this link"}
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
    if (await connectLink()) navigate('/social?tab=friends', { replace: true })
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
        <AlertBanner variant="info" description="You can't summon yourself. Share this link with people you want to be friends with." className="mb-4 text-left" />
        <Link to="/social?tab=friends" className={buttonClass({ variant: 'primary', size: 'lg', fullWidth: true })}>Go to friends</Link>
      </>
    )
  } else if (relationship === 'friends') {
    body = (
      <>
        <p className="mb-4 text-stone-600 dark:text-stone-400">You're already friends. Your fates are bound.</p>
        <Link to="/social?tab=friends" className={buttonClass({ variant: 'primary', size: 'lg', fullWidth: true })}>Go to friends</Link>
      </>
    )
  } else {
    body = <Button variant="primary" size="lg" fullWidth loading={isConnecting} onClick={connect}>Become friends</Button>
  }

  return shell(
    <>
      <h1 className="text-heading sm:text-title mb-1 [overflow-wrap:anywhere] text-stone-900 dark:text-stone-50">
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
