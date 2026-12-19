import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftIcon, EllipsisVerticalIcon, UserMinusIcon } from '@heroicons/react/24/outline'
import { Button, IconButton } from '../../components/ui/Button'
import AlertBanner from '../../components/AlertBanner'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { useToast } from '../../components/ui/Toast'
import { RecipeGrid } from '../../components/recipes/RecipeGrid'
import { LoadMoreSentinel } from '../../components/recipes/LoadMoreSentinel'
import { useAuth } from '../../contexts/AuthContext'
import { getNextOffset } from '../../hooks/useRecipes'
import { apiService } from '../../services/api'
import { friendsApi, formatMembers } from '../../services/friendsApi'
import { isApiError } from '../../offline/errors'
import { queryKeys } from '../../query/keys'
import { useBusy } from './useBusy'

const PAGE_SIZE = 24
const noop = () => {}

/** One-item "⋯" menu. */
function FriendMenu({ onRemove, busy }: { onRemove: () => void; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      } else if (e.key === 'Tab') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <IconButton
        ref={buttonRef}
        icon={EllipsisVerticalIcon}
        label="Friend actions"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(o => !o)}
      />
      {open && (
        <div role="menu" aria-label="Friend actions" className="absolute right-0 top-full z-20 mt-1 w-48 rounded-xl border border-stone-200 bg-surface p-1 shadow-[0_8px_24px_-12px_rgb(28_25_23/0.25)] dark:border-stone-700 dark:shadow-none">
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onRemove() }}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-red-700 hover:bg-stone-100 focus-visible:bg-stone-100 focus-visible:outline-none dark:text-red-400 dark:hover:bg-stone-800 dark:focus-visible:bg-stone-800"
          >
            <UserMinusIcon className="size-[1.125rem]" aria-hidden="true" />
            Remove friend
          </button>
        </div>
      )}
    </div>
  )
}

/** A friend household's recipes (`/social/friends/:householdId`). */
function FriendPage() {
  const { householdId = '' } = useParams<{ householdId: string }>()
  const { user, household, isLoading: authLoading } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const confirm = useConfirm()
  const { toast } = useToast()
  const { isBusy, run } = useBusy()
  const copying = useRef(new Set<string>())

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
      to="/social"
      className="-ml-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-50"
    >
      <ArrowLeftIcon className="size-4" aria-hidden="true" />
      Friends
    </Link>
  )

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

  const handleRemove = async () => {
    if (!info) return
    const ok = await confirm({
      title: `Remove ${info.name} as a friend?`,
      description: "You won't see each other's recipes anymore.",
      confirmLabel: 'Remove',
      tone: 'danger'
    })
    if (!ok) return
    await run('unfriend', async () => {
      try {
        await friendsApi.unfriend(householdId)
        queryClient.removeQueries({ queryKey: queryKeys.friendRecipes(householdId) })
        await queryClient.invalidateQueries({ queryKey: queryKeys.friends })
        toast({ variant: 'success', message: `Removed ${info.name}` })
        navigate('/social', { replace: true })
      } catch (err) {
        toast({ variant: 'error', message: err instanceof Error ? err.message : "Couldn't remove this friend" })
      }
    })
  }

  const handleCopy = async (id: string) => {
    if (copying.current.has(id)) return
    copying.current.add(id)
    try {
      const copied = await apiService.copyRecipe(id, { householdId: household?.id })
      await queryClient.invalidateQueries({ queryKey: queryKeys.recipes })
      navigate(`/recipe/${copied.id}/edit`)
    } catch (err) {
      toast({ variant: 'error', message: err instanceof Error ? err.message : 'Failed to copy recipe' })
    } finally {
      copying.current.delete(id)
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:py-8">
      {backLink}

      {query.isLoading || !info ? (
        <p role="status" className="mt-4 text-sm text-stone-500 dark:text-stone-400">Loading recipes...</p>
      ) : (
        <>
          <div className="mt-2 mb-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-title text-stone-900 dark:text-stone-50">{info.name}</h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{formatMembers(info.members)}</p>
            </div>
            <FriendMenu onRemove={handleRemove} busy={isBusy('unfriend')} />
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
                onCopy={handleCopy}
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
