import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigationType } from 'react-router-dom'
import { useInfiniteQuery } from '@tanstack/react-query'
import { BookOpenIcon, ChatBubbleLeftIcon, PhotoIcon } from '@heroicons/react/24/outline'
import AlertBanner from '../../../components/AlertBanner'
import { OFFLINE_SOCIAL, useOptionalOffline } from '../../../contexts/OfflineContext'
import { RecipeCard } from '../../../components/RecipeCard'
import { CommentPhoto } from '../../../components/recipes/CommentPhoto'
import { CommentText } from '../../../components/recipes/commentEmoji'
import { LoadMoreSentinel } from '../../../components/recipes/LoadMoreSentinel'
import { Button } from '../../../components/ui/Button'
import { Lightbox } from '../../../components/ui/Lightbox'
import { useFriends } from '../../../hooks/useFriends'
import { getNextOffset } from '../../../hooks/useRecipes'
import { useSaveRecipe } from '../../../hooks/useSaveRecipe'
import { formatRelativeTime } from '../../../offline/relativeTime'
import { queryKeys } from '../../../query/keys'
import { apiService, type Recipe } from '../../../services/api'
import { nameSuffix } from '../../../utils/displayNameSuffix'
import { commentPhotoSrc } from '../../../utils/commentPhoto'
import { useInviteFriends } from '../useInviteFriends'

const PAGE_SIZE = 10
const SHOWN_COMMENTS = 2

// Where the feed was when a link in it was last followed; used once, when Back returns to the feed
let feedScrollY = 0

const link = 'rounded-sm font-medium text-accent-600 underline-offset-2 hover:underline dark:text-accent-400'

/** A photo post: the newest activity is somebody's photo, shown large instead of the recipe card, with the recipe as a line below. */
function PhotoPost({ recipe }: { recipe: Recipe }) {
  const photo = recipe.latestPhoto!
  const [open, setOpen] = useState(false)
  const src = commentPhotoSrc(photo.imageUrl)
  const who = `@${photo.username}${nameSuffix(photo.username, photo.displayName)}`
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="View photo" className="flex w-full justify-center overflow-hidden rounded-xl bg-stone-100 dark:bg-stone-800">
        <img src={src} alt={`Photo by @${photo.username}`} loading="lazy" className="max-h-[30rem] w-full object-contain" />
      </button>
      {open && <Lightbox src={src} alt={`Photo by @${photo.username}`} caption={who} onClose={() => setOpen(false)} />}
      <p className="mt-1.5 px-1 text-[0.8125rem] leading-5 text-stone-700 dark:text-stone-300">
        <span className="font-medium text-stone-900 dark:text-stone-50">@{photo.username}</span><span className="text-stone-500 dark:text-stone-400">{nameSuffix(photo.username, photo.displayName)}</span>
        {photo.body && <> <CommentText text={photo.body} /></>}
      </p>
      <p className="mt-0.5 px-1 text-[0.8125rem] leading-5">
        <Link to={`/recipe/${recipe.id}`} className={link}>
          {recipe.name}{recipe.authorHouseholdName ? ` · ${recipe.authorHouseholdName}` : ''} →
        </Link>
      </p>
    </>
  )
}

/** One feed entry: why it is here, the recipe card, and its latest comments. Comment text is plain text. */
function FeedItem({ recipe, onSave }: { recipe: Recipe; onSave: (recipe: Recipe) => void }) {
  const photoPost = recipe.lastActivityType === 'comment_photo' && !!recipe.latestPhoto
  const commented = recipe.lastActivityType === 'comment'
  const Icon = photoPost ? PhotoIcon : commented ? ChatBubbleLeftIcon : BookOpenIcon
  const when = recipe.lastActivityAt ? formatRelativeTime(Date.parse(recipe.lastActivityAt)) : ''
  // The photo post already shows its own photo comment
  const comments = (recipe.latestComments ?? []).filter(c => !photoPost || c.id !== recipe.latestPhoto!.commentId)
  const total = recipe.commentCount ?? comments.length
  const commentsLink = `/recipe/${recipe.id}#comments`

  return (
    <article>
      <p className="mb-1.5 flex items-center gap-1.5 text-xs leading-4 text-stone-500 dark:text-stone-400">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">
          @{recipe.lastActivityUsername} {photoPost ? 'added a photo' : commented ? 'commented' : 'added a recipe'} · {when}
        </span>
      </p>
      {photoPost ? <PhotoPost recipe={recipe} /> : <RecipeCard recipe={recipe} layout="list" onCopy={onSave} />}
      <div className="mt-1.5 space-y-1 px-1 text-[0.8125rem] leading-5 text-stone-700 dark:text-stone-300">
        {comments.map(c => (
          <div key={c.id}>
            <p className="line-clamp-2 break-words">
              <span className="font-medium text-stone-900 dark:text-stone-50">@{c.username}</span><span className="text-stone-500 dark:text-stone-400">{nameSuffix(c.username, c.displayName)}</span>{c.body && <> <CommentText text={c.body} /></>}
            </p>
            {c.imageUrl && <CommentPhoto imageUrl={c.imageUrl} alt={`Photo by @${c.username}`} caption={`@${c.username}${nameSuffix(c.username, c.displayName)}`} small />}
          </div>
        ))}
        <p className="flex gap-4">
          {total > SHOWN_COMMENTS && <Link to={commentsLink} className={link}>View all {total} comments</Link>}
          <Link to={commentsLink} className={link}>Comment</Link>
        </p>
      </div>
    </article>
  )
}

/** The Feed tab: Friends and Public recipes of your household and your friends, newest activity first. */
function FeedTab() {
  const save = useSaveRecipe()
  const friends = useFriends()
  const { invite, isInviting } = useInviteFriends()
  const navigationType = useNavigationType()
  const isOnline = useOptionalOffline()?.isOnline ?? true

  const query = useInfiniteQuery({
    queryKey: queryKeys.feed,
    queryFn: ({ pageParam }) =>
      apiService.getRecipesPage({ scope: 'feed', fields: 'summary', limit: PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: getNextOffset
  })

  // Back to the feed: the cached pages render at once, so the old scroll position can be restored.
  // (Runs after ScrollToTop, which scrolls every route change to the top.)
  const hadData = useRef(!!query.data)
  useEffect(() => {
    if (navigationType === 'POP' && hadData.current && feedScrollY) window.scrollTo(0, feedScrollY)
    feedScrollY = 0
  }, [navigationType])

  // Offset paging can return a recipe twice when the order shifts between page fetches
  const recipes = useMemo(() => {
    const seen = new Set<string>()
    return (query.data?.pages.flatMap(p => p.recipes) ?? []).filter(r => !seen.has(r.id) && !!seen.add(r.id))
  }, [query.data])
  const total = query.data?.pages[query.data.pages.length - 1]?.total ?? 0

  if (!isOnline && !query.data) return <AlertBanner variant="info" description={OFFLINE_SOCIAL} />
  if (query.isLoading || friends.isLoading) {
    return <p role="status" className="text-sm text-stone-500 dark:text-stone-400">Gathering the feed…</p>
  }
  if (query.isError && !query.data) {
    return (
      <AlertBanner
        variant="error"
        description={query.error instanceof Error ? query.error.message : "Couldn't load the feed"}
        actions={<Button size="sm" onClick={() => query.refetch()}>Try again</Button>}
      />
    )
  }
  // Without friends there is nothing to follow, even if your own recipes are in the feed
  const noFriends = friends.data?.friends.length === 0
  if (recipes.length === 0 || noFriends) {
    return (
      <div className="py-10 text-center">
        <p className="mb-4 text-sm text-stone-600 dark:text-stone-400">
          It's quiet. Too quiet. Invite friends to see the recipes they share.
        </p>
        <Button onClick={invite} disabled={isInviting}>Invite friends</Button>
      </div>
    )
  }

  return (
    // Capture phase: remember the scroll position before a link in the feed navigates away
    <div onClickCapture={e => { if ((e.target as Element).closest('a')) feedScrollY = window.scrollY }}>
      <div className="space-y-6">
        {recipes.map(recipe => <FeedItem key={recipe.id} recipe={recipe} onSave={save} />)}
      </div>
      <LoadMoreSentinel
        hasNextPage={!!query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        isError={query.isFetchNextPageError}
        total={total}
        onLoadMore={() => { void query.fetchNextPage() }}
      />
    </div>
  )
}

export default FeedTab
