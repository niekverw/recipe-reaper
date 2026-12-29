import { useMemo } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useInfiniteQuery } from '@tanstack/react-query'
import { ArrowLeftIcon, UserMinusIcon } from '@heroicons/react/24/outline'
import { Button } from '../../components/ui/Button'
import { OneItemMenu } from '../../components/ui/OneItemMenu'
import AlertBanner from '../../components/AlertBanner'
import { OFFLINE_SOCIAL, useOptionalOffline } from '../../contexts/OfflineContext'
import { RecipeGrid } from '../../components/recipes/RecipeGrid'
import { LoadMoreSentinel } from '../../components/recipes/LoadMoreSentinel'
import { useAuth } from '../../contexts/AuthContext'
import { getNextOffset } from '../../hooks/useRecipes'
import { useSaveRecipe } from '../../hooks/useSaveRecipe'
import { useRemoveFriend } from './useRemoveFriend'
import { friendsApi, formatMembers } from '../../services/friendsApi'
import { isApiError } from '../../offline/errors'
import { queryKeys } from '../../query/keys'

const PAGE_SIZE = 24
const noop = () => {}

/** A friend household's recipes (`/social/friends/:householdId`). */
function FriendPage() {
  const { householdId = '' } = useParams<{ householdId: string }>()
  const { user, isLoading: authLoading } = useAuth()
  const navigate = useNavigate()
  const removeFriend = useRemoveFriend()
  const save = useSaveRecipe()
  const isOnline = useOptionalOffline()?.isOnline ?? true

  const query = useInfiniteQuery({
    queryKey: queryKeys.friendRecipes(householdId),
    queryFn: ({ pageParam }) => friendsApi.recipes(householdId, PAGE_SIZE, pageParam),
    initialPageParam: 0,
    getNextPageParam: getNextOffset,
    enabled: !!user,
    retry: (count, err) => !(isApiError(err) && err.status === 404) && count < 1
  })

  const recipes = useMemo(() => {
    const seen = new Set<string>()
    return (query.data?.pages.flatMap(p => p.recipes) ?? []).filter(r => !seen.has(r.id) && !!seen.add(r.id))
  }, [query.data])

  if (authLoading) return null
  if (!user) return <Navigate to="/login" replace />

  const backLink = (
    <Link
      to="/social?tab=friends"
      className="-ml-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-50"
    >
      <ArrowLeftIcon className="size-4" aria-hidden="true" />
      Friends
    </Link>
  )

  if (!isOnline && !query.data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-6">
        {backLink}
        <div className="mt-4"><AlertBanner variant="info" description={OFFLINE_SOCIAL} /></div>
      </div>
    )
  }

  if (query.isError) {
    const notFriend = isApiError(query.error) && query.error.status === 404
    return (
      <div className="mx-auto max-w-2xl px-4 py-6">
        {backLink}
        <div className="mt-4">
          {notFriend ? (
            <AlertBanner variant="info" description="You're not friends with this household." />
          ) : (
            <AlertBanner
              variant="error"
              description={query.error instanceof Error ? query.error.message : "Couldn't load the recipes"}
              actions={<Button size="sm" onClick={() => query.refetch()}>Try again</Button>}
            />
          )}
        </div>
      </div>
    )
  }

  const info = query.data?.pages[0]?.household
  const total = query.data?.pages[query.data.pages.length - 1]?.total ?? 0

  const handleRemove = () => {
    if (info) void removeFriend.remove(householdId, info.name, () => navigate('/social?tab=friends', { replace: true }))
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:py-8">
      {backLink}

      {query.isLoading || !info ? (
        <p role="status" className="mt-4 text-sm text-stone-500 dark:text-stone-400">Unearthing recipes…</p>
      ) : (
        <>
          <div className="mt-2 mb-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-title text-stone-900 dark:text-stone-50">{info.name}</h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{formatMembers(info.members)}</p>
            </div>
            <OneItemMenu label="Friend actions" itemLabel="Remove friend" itemIcon={UserMinusIcon} onSelect={handleRemove} busy={removeFriend.isBusy(householdId)} />
          </div>

          {recipes.length === 0 ? (
            <p className="py-10 text-center text-sm text-stone-600 dark:text-stone-400">
              {info.name} hasn't shared any recipes yet.
            </p>
          ) : (
            <>
              <RecipeGrid
                recipes={recipes}
                viewMode="grid"
                onEdit={noop}
                onDelete={noop}
                onCopy={save}
              />
              <LoadMoreSentinel
                hasNextPage={!!query.hasNextPage}
                isFetchingNextPage={query.isFetchingNextPage}
                isError={query.isFetchNextPageError}
                total={total}
                onLoadMore={() => { void query.fetchNextPage() }}
              />
            </>
          )}
        </>
      )}
    </div>
  )
}

export default FriendPage
