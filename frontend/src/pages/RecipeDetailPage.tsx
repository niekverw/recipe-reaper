import { Fragment, useState, useEffect, useCallback, useRef, useMemo, type ReactNode } from 'react'
import { nameSuffix } from '../utils/displayNameSuffix'
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom'
import {
  ArrowLeftIcon,
  ClockIcon,
  PencilIcon,
  TrashIcon,
  ShareIcon,
  CheckIcon,
  ScaleIcon,
  ChevronDownIcon,
  ArrowPathIcon,
  BookmarkIcon,
  DocumentDuplicateIcon,
  SparklesIcon,
  XMarkIcon,
  ShoppingBagIcon,
  ChevronUpIcon
} from '@heroicons/react/24/outline'
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid'
import { apiService, Recipe, IngredientCategory } from '../services/api'
import { useSaveRecipe } from '../hooks/useSaveRecipe'
import { isNetworkError, isApiError } from '../offline/errors'
import { recent } from '../offline/recent'
import { getSavedRecipe, library } from '../offline/library'
import { addRecipeItems } from '../offline/shoppingListStore'
import { useOptionalOffline } from '../contexts/OfflineContext'
import { useAuth } from '../contexts/AuthContext'
import { IngredientHelper } from '../utils/ingredientHelper'
import { TagHelper } from '../utils/tagHelper'
import { getRandomLoadingHumor } from '../utils/humor'
import ChefNotes from '../components/ChefNotes'
import TextWithHeaders from '../components/TextWithHeaders'
import AlertBanner from '../components/AlertBanner'
import { TextHeaderParser } from '../utils/textHeaderParser'
import { stripStepMarker, splitLeadIn } from '../utils/instructionNormalizer'
import ResponsiveImage from '../components/ResponsiveImage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { friendsApi } from '../services/friendsApi'
import { useFriendRefresh } from '../hooks/useFriendRefresh'
import { queryKeys } from '../query/keys'
import { RecipeComments } from '../components/recipes/RecipeComments'
import { RecipeImageSlides } from '../components/recipes/RecipeImageSlides'
import { FriendRecipeTeaser } from '../components/FriendRecipeTeaser'
import { FriendLinkBanner } from '../components/FriendLinkBanner'
import { scaleIngredient } from '../utils/scaleIngredient'
import { META_LINK } from '../components/chipStyles'
import { SourceAttribution } from '../components/SourceAttribution'
import { CONTENT } from '../constants/content'
import { useConfirm } from '../components/ui/ConfirmDialog'
import { useToast } from '../components/ui/Toast'
import { getStageText, showBackupNotice, STILL_WORKING_MESSAGE, useElapsedSeconds } from '../utils/aiProgress'
import { Button, IconButton, Spinner } from '../components/ui/Button'
import { FIELD } from '../components/ui/fieldStyles'
import { mapRecipeImageSizes } from '../utils/recipeImages'
import { formatMinutes } from '../utils/formatMinutes'

interface ShoppingListButtonState {
  isLoading: boolean
  justAdded: boolean
}

/** Show the saved copy when the server has not answered after this long. */
export const SLOW_RECIPE_MS = 3_000

/** Tapping a tag searches the tab the recipe belongs to: yours, your friends' or the public one. */
function tagSearch(recipe: Recipe, tag: string) {
  const scope = recipe.canEdit ? '' : recipe.visibility === 'friends' ? 'scope=friends&' : 'scope=public&'
  return `${scope}tag=${encodeURIComponent(tag)}`
}

function useShoppingListButtonState() {
  const [state, setState] = useState<ShoppingListButtonState>({
    isLoading: false,
    justAdded: false
  })

  const setLoading = useCallback((loading: boolean) => {
    setState(prev => ({ ...prev, isLoading: loading }))
  }, [])

  const setSuccess = useCallback(() => {
    setState({ isLoading: false, justAdded: true })
  }, [])

  const setError = useCallback(() => {
    setState({ isLoading: false, justAdded: false })
  }, [])

  const reset = useCallback(() => {
    setState(prev => (prev.justAdded ? { ...prev, justAdded: false } : prev))
  }, [])

  return {
    ...state,
    setLoading,
    setSuccess,
    setError,
    reset
  }
}

function getShoppingListButtonContent(
  isLoading: boolean,
  justAdded: boolean,
  checkedIngredients: Set<number>
) {
  if (isLoading) {
    return (
      <>
        <Spinner className="size-[1.125rem]" />
        Adding...
      </>
    )
  }

  if (justAdded) {
    return (
      <>
        <CheckIcon aria-hidden="true" />
        Added to Shopping List
      </>
    )
  }

  const selectedCount = checkedIngredients.size
  const buttonText = selectedCount > 0
    ? `Add ${selectedCount} Selected to Shopping List`
    : 'Add All to Shopping List'

  return (
    <>
      <ShoppingBagIcon aria-hidden="true" />
      {buttonText}
    </>
  )
}

interface IngredientItemProps {
  ingredient: string
  isChecked: boolean
  onToggle: () => void
  scale: number
}

/** Square check mark used by ingredients; purely visual (the row is the control). */
function CheckMark({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-0.5 flex size-[1.125rem] shrink-0 items-center justify-center rounded-[5px] ring-1 ring-inset transition-colors ${
        checked
          ? 'bg-accent-600 text-white ring-accent-600 dark:bg-accent-500 dark:ring-accent-500 dark:text-stone-950'
          : 'bg-surface ring-stone-300 group-hover:ring-stone-400 dark:ring-stone-600'
      }`}
    >
      {checked && <CheckIcon className="size-3 stroke-[2.5]" />}
    </span>
  )
}

function IngredientItem({ ingredient, isChecked, onToggle, scale }: IngredientItemProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isChecked}
      onClick={onToggle}
      className="group -mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]"
    >
      <CheckMark checked={isChecked} />
      <span className={`flex-1 text-[0.9375rem] leading-6 tabular-nums ${isChecked ? 'text-stone-400 line-through decoration-stone-300 dark:text-stone-500 dark:decoration-stone-600' : 'text-stone-800 dark:text-stone-100'}`}>
        {scaleIngredient(ingredient, scale)}
      </span>
    </button>
  )
}

interface InstructionStepProps {
  instruction: string
  stepNumber: number
  isCompleted: boolean
  onToggle: () => void
}

function InstructionStep({ instruction, stepNumber, isCompleted, onToggle }: InstructionStepProps) {
  const textClass = `max-w-[65ch] text-base leading-7 sm:text-[1.0625rem] ${isCompleted ? 'text-stone-400 line-through decoration-stone-300 dark:text-stone-500 dark:decoration-stone-600' : 'text-stone-800 group-hover:text-stone-950 dark:text-stone-200 dark:group-hover:text-stone-50'}`
  const leadIn = splitLeadIn(instruction)
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={isCompleted}
      className="group grid w-full grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 rounded-lg py-4 text-left transition-colors sm:grid-cols-[2.75rem_minmax(0,1fr)]"
    >
      <span
        aria-hidden="true"
        className={`font-serif text-2xl font-semibold leading-7 tabular-nums transition-colors ${
          isCompleted ? 'text-stone-300 dark:text-stone-600' : 'text-accent-600 dark:text-accent-400'
        }`}
      >
        {isCompleted ? <CheckIcon className="mt-1 size-5 stroke-2 text-accent-600 dark:text-accent-400" /> : stepNumber}
      </span>
      {leadIn ? (
        <p className={textClass}>
          <strong className="font-semibold text-stone-900 dark:text-stone-50">{leadIn.lead}</strong> {leadIn.body}
        </p>
      ) : (
        <TextWithHeaders text={instruction} className={textClass} />
      )}
    </button>
  )
}

interface TruncatedDescriptionProps {
  text: string
  maxLength?: number
}

function TruncatedDescription({ text, maxLength = 1000 }: TruncatedDescriptionProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const needsTruncation = text.length > maxLength
  const textClass = 'max-w-[65ch] text-base leading-relaxed text-stone-700 sm:text-[1.0625rem] dark:text-stone-300'

  if (!needsTruncation) {
    return <TextWithHeaders text={text} className={textClass} />
  }

  return (
    <div>
      <div className="relative">
        <TextWithHeaders text={isExpanded ? text : text.slice(0, maxLength)} className={textClass} />
        {!isExpanded && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-canvas to-transparent" />
        )}
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setIsExpanded(!isExpanded)}
        className="-ml-2.5 mt-1 !text-accent-700 dark:!text-accent-300"
      >
        {isExpanded ? 'Show less' : 'Read more'}
        {isExpanded ? <ChevronUpIcon aria-hidden="true" /> : <ChevronDownIcon aria-hidden="true" />}
      </Button>
    </div>
  )
}

/** Write responses (edit, enhance) leave out the viewer fields (comments, save state): keep what the page already has. */
const mergeUpdated = (prev: Recipe | null, updated: Recipe): Recipe =>
  // A response for a recipe that is no longer open (the user navigated meanwhile) is ignored
  prev ? (prev.id !== updated.id ? prev : { ...prev, ...updated }) : updated

function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>()
  // Share token from an "anyone with the link" share URL (/recipe/:id?s=...)
  const [searchParams, setSearchParams] = useSearchParams()
  const shareToken = searchParams.get('s') || undefined
  // Friend code from a recipe share link (/recipe/:id?f=...)
  const friendCode = searchParams.get('f') || undefined
  // Read by the loader without making it refetch when we add ?s= to the address bar ourselves
  const shareTokenRef = useRef(shareToken)
  shareTokenRef.current = shareToken
  const currentIdRef = useRef(id)
  currentIdRef.current = id
  const friendCodeRef = useRef(friendCode)
  friendCodeRef.current = friendCode
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { user, household } = useAuth()
  const { adoptHousehold } = useFriendRefresh()
  const save = useSaveRecipe()
  const userId = user?.id
  const isOnline = useOptionalOffline()?.isOnline ?? true
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  // Set when the recipe came from the on-device copy instead of the server
  const [cachedAt, setCachedAt] = useState<number | null>(null)
  // The saved copy is on screen while the server's answer is still on its way
  const [waiting, setWaiting] = useState(false)
  const offline = cachedAt !== null || !isOnline
  const offlineTitle = offline ? 'Unavailable offline' : undefined
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // The server said this is a Friends recipe shared with the friend link (?f=) and the visitor is not a friend yet
  const [friendShared, setFriendShared] = useState(false)
  // Bumped to load the recipe again (after becoming friends from a friend link)
  const [reloadKey, setReloadKey] = useState(0)
  const [isCopying, setIsCopying] = useState(false)
  const [scale, setScale] = useState(1)
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(new Set())
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set())
  const [showScaleMenu, setShowScaleMenu] = useState(false)
  const [showImageModal, setShowImageModal] = useState(false)
  // The recipe a chef's-notes request is running for; the "Enhancing..." state belongs to that recipe only
  const [enhancingId, setEnhancingId] = useState<string | null>(null)
  const isEnhancing = enhancingId !== null && enhancingId === recipe?.id
  const enhanceElapsed = useElapsedSeconds(isEnhancing)
  const [enhancementError, setEnhancementError] = useState<string | null>(null)
  const [showTagInput, setShowTagInput] = useState(false)
  const [newTag, setNewTag] = useState('')
  const [availableTags, setAvailableTags] = useState<string[]>([])
  const [isUpdatingTags, setIsUpdatingTags] = useState(false)
  const [showTagSuggestions, setShowTagSuggestions] = useState(false)
  const [filteredTagSuggestions, setFilteredTagSuggestions] = useState<string[]>([])
  const [highlightedTagIndex, setHighlightedTagIndex] = useState(0)
  const shoppingListButton = useShoppingListButtonState()
  // Fetched ahead (only when the household already exists) so the Share button can open the phone share sheet
  // straight from the tap; otherwise handleShare fetches it on click
  const shareFriendCode = useQuery({
    queryKey: queryKeys.friendCode,
    queryFn: friendsApi.getCode,
    enabled: Boolean(household && recipe?.canEdit && recipe.visibility !== 'household')
  })
  // Photos from the comments the viewer may read (the same query the comments dialog uses), newest first
  const commentPhotos = useQuery({
    queryKey: queryKeys.comments(recipe?.id ?? ''),
    queryFn: () => apiService.getComments(recipe!.id),
    enabled: Boolean(recipe?.canComment && (recipe.commentCount ?? 0) > 0 && !offline)
  })
  const photos = useMemo(() => (commentPhotos.data ?? []).filter(c => c.imageUrl).reverse(), [commentPhotos.data])
  const scaleMenuRef = useRef<HTMLDivElement | null>(null)

  // Section refs for mobile navigation
  const descriptionRef = useRef<HTMLDivElement | null>(null)
  const ingredientsRef = useRef<HTMLDivElement | null>(null)
  const instructionsRef = useRef<HTMLDivElement | null>(null)
  const notesRef = useRef<HTMLDivElement | null>(null)

  const openImageModal = useCallback(() => {
    setShowImageModal(true)
    // lock body scroll
    document.body.style.overflow = 'hidden'
  }, [])

  const closeImageModal = useCallback(() => {
    setShowImageModal(false)
    // restore body scroll
    document.body.style.overflow = ''
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showImageModal) closeImageModal()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showImageModal, closeImageModal])

  const setCommentCount = useCallback((count: number) => {
    setRecipe(r => (r && r.commentCount !== count ? { ...r, commentCount: count } : r))
  }, [])

  const loadAvailableTags = async () => {
    try {
      const tags = await apiService.getAllTags()
      setAvailableTags(tags)
    } catch (err) {
      console.error('Failed to load available tags:', err)
    }
  }

  useEffect(() => {
    // Set when another recipe is opened: a late answer for this one is ignored
    let stale = false
    let slow: ReturnType<typeof setTimeout> | undefined
    let answered = false

    // `early`: the request is still running, so the server's answer wins if it beats the database
    const showSaved = async (early = false) => {
      const saved = id && userId ? await getSavedRecipe(userId, id) : undefined
      if (stale || !saved || (early && answered)) return false
      setRecipe(saved.recipe)
      setCachedAt(saved.savedAt)
      setLoading(false)
      return true
    }

    const loadRecipe = async () => {
      if (!id) {
        setError('No recipe ID provided')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError(null)
        setFriendShared(false)
        setCachedAt(null)
        setWaiting(false)
        slow = setTimeout(async () => {
          if (await showSaved(true) && !answered) setWaiting(true)
        }, SLOW_RECIPE_MS)
        const fetchedRecipe = await apiService.getRecipe(id, shareTokenRef.current, friendCodeRef.current)
        answered = true
        if (stale) return
        setRecipe(fetchedRecipe)
        setCachedAt(null)
        if (userId) void recent.touch(userId, fetchedRecipe)
      } catch (err) {
        answered = true
        if (stale) return
        const unreachable = isNetworkError(err) || (isApiError(err) && err.status >= 500)
        if (unreachable && await showSaved()) return
        if (stale) return
        if (isNetworkError(err) && userId) {
          setError("You're offline and this recipe hasn't been saved on this device.")
        } else {
          if (isApiError(err) && (err.status === 403 || err.status === 404)) {
            setFriendShared(err.code === 'FRIEND_SHARED')
            if (userId) {
              void recent.remove(userId, id)
              void library.remove(userId, id)
            }
          }
          setError(err instanceof Error ? err.message : 'Failed to load recipe')
        }
        console.error('Failed to load recipe:', err)
      } finally {
        clearTimeout(slow)
        if (!stale) {
          setWaiting(false)
          setLoading(false)
        }
      }
    }

    loadRecipe()
    loadAvailableTags()
    return () => {
      stale = true
      clearTimeout(slow)
    }
  }, [id, userId, reloadKey])

  // Keep the address bar shareable: for a Private recipe that the viewer can edit,
  // put its share token in the URL so copying the address bar gives a working link
  useEffect(() => {
    if (!recipe || recipe.visibility !== 'household' || !recipe.shareToken || shareToken === recipe.shareToken) return
    const token = recipe.shareToken
    setSearchParams(prev => {
      const next = new URLSearchParams(prev)
      next.set('s', token)
      return next
    }, { replace: true })
  }, [recipe, shareToken, setSearchParams])

  useEffect(() => {
    if (showTagInput && newTag) {
      const filtered = availableTags.filter(tag =>
        tag.toLowerCase().includes(newTag.toLowerCase()) &&
        !recipe?.tags?.includes(tag)
      ).slice(0, 10)
      setFilteredTagSuggestions(filtered)
      setHighlightedTagIndex(0)
      setShowTagSuggestions(filtered.length > 0)
    } else if (showTagInput && newTag === '') {
      // Show all available tags when input is empty but focused
      const filtered = availableTags.filter(tag =>
        !recipe?.tags?.includes(tag)
      ).slice(0, 10)
      setFilteredTagSuggestions(filtered)
      setHighlightedTagIndex(0)
      setShowTagSuggestions(filtered.length > 0)
    } else {
      setFilteredTagSuggestions([])
      setShowTagSuggestions(false)
    }
  }, [newTag, showTagInput, availableTags, recipe?.tags])

  useEffect(() => {
    if (!showScaleMenu) return

    const handleClickOutside = (event: MouseEvent) => {
      if (!scaleMenuRef.current) return
      if (!scaleMenuRef.current.contains(event.target as Node)) {
        setShowScaleMenu(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowScaleMenu(false)
      }
    }

    window.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [showScaleMenu])

  if (loading) {
    return (
      <div className="px-4 py-8 max-w-4xl mx-auto">
        <div className="text-center py-20">
          <Spinner className="mx-auto mb-4 size-6 text-stone-400" />
          <p className="text-stone-600 dark:text-stone-400">Loading recipe...</p>
          <p className="text-sm text-stone-500 dark:text-stone-500 mt-2">
            {getRandomLoadingHumor()}
          </p>
        </div>
      </div>
    )
  }

  if (error || !recipe) {
    const notFound = (
      <div className="px-4 py-8 max-w-4xl mx-auto">
        <div className="text-center py-20">
          <div className="max-w-md mx-auto">
            <div className="w-12 h-12 bg-stone-900/[0.04] dark:bg-white/[0.06] rounded-full flex items-center justify-center mx-auto mb-4">
              <ClockIcon className="w-6 h-6 text-stone-400" aria-hidden="true" />
            </div>
            <h1 className="text-title mb-2 text-stone-900 dark:text-stone-50">Recipe Not Found</h1>
            <p className="text-stone-600 dark:text-stone-400 mb-6">
              {error || "The recipe you're looking for doesn't exist or has been removed."}
            </p>
            <Button variant="primary" icon={ArrowLeftIcon} onClick={() => navigate('/')}>
              Back to Recipes
            </Button>
          </div>
        </div>
      </div>
    )

    // The server only sends this for a Friends recipe opened with its owner's current friend link
    if (friendShared && friendCode && id) {
      return (
        <FriendRecipeTeaser
          code={friendCode}
          returnTo={`/recipe/${id}?f=${encodeURIComponent(friendCode)}`}
          onConnected={() => setReloadKey(k => k + 1)}
          fallback={notFound}
        />
      )
    }
    return notFound
  }

  const toggleIngredient = (index: number) => {
    const newChecked = new Set(checkedIngredients)
    if (newChecked.has(index)) {
      newChecked.delete(index)
    } else {
      newChecked.add(index)
    }
    setCheckedIngredients(newChecked)
    shoppingListButton.reset()
  }

  const toggleStep = (index: number) => {
    const newCompleted = new Set(completedSteps)
    if (newCompleted.has(index)) {
      newCompleted.delete(index)
    } else {
      newCompleted.add(index)
    }
    setCompletedSteps(newCompleted)
  }

  // One Share button: phones get the native share sheet (which includes Copy); computers copy the link
  const showShareSheet = typeof navigator.share === 'function' &&
    (window.matchMedia?.('(pointer: coarse)').matches ?? false)

  const handleShare = async () => {
    // Our own Friends and Public recipes are shared with the household's friend link (?f=), which also
    // invites the visitor to become friends. Private recipes are shared as "anyone with the link" URLs:
    // editors get the recipe's share token from the API; someone who opened a share link passes on the token.
    const base = `${window.location.origin}/recipe/${recipe.id}`
    let url = base
    if (recipe.canEdit && recipe.visibility !== 'household') {
      try {
        const { code } = shareFriendCode.data ?? await friendsApi.getCode()
        await adoptHousehold()
        url = `${base}?f=${encodeURIComponent(code)}`
      } catch (err) {
        console.error('Failed to get the friend link:', err)
      }
    } else if (recipe.visibility === 'household') {
      const token = recipe.shareToken || shareToken
      if (token) url = `${base}?s=${encodeURIComponent(token)}`
    }
    if (showShareSheet) {
      // Phone share sheet (includes "Copy"); dismissing it rejects, which is fine
      navigator.share({ title: recipe.name, text: recipe.description, url }).catch(() => {})
    } else {
      navigator.clipboard.writeText(url).then(
        () => toast({ variant: 'success', message: 'Link copied' }),
        () => toast({ variant: 'error', message: "Couldn't copy the link" })
      )
    }
  }

  const scaleOptions = [
    { key: '0.5', label: '½x', value: 0.5 },
    { key: '1', label: '1x', value: 1 },
    { key: '1.5', label: '1½x', value: 1.5 },
    { key: '2', label: '2x', value: 2 },
    { key: '3', label: '3x', value: 3 },
    { key: '4', label: '4x', value: 4 }
  ]
  
  const handleScaleChange = (newScale: number) => {
    setScale(newScale)
    setShowScaleMenu(false)
  }

  const handleEnhanceRecipe = async () => {
    if (!recipe) return

    const startedFor = recipe.id
    try {
      setEnhancingId(startedFor)
      setEnhancementError(null)
      const response = await apiService.enhanceRecipe(startedFor, Boolean(recipe.aiEnhancedNotes))
      setRecipe(prev => mergeUpdated(prev, response.recipe))
    } catch (err) {
      if (currentIdRef.current === startedFor) setEnhancementError(err instanceof Error ? err.message : 'Failed to enhance recipe')
      console.error('Failed to enhance recipe:', err)
    } finally {
      setEnhancingId(cur => (cur === startedFor ? null : cur))
    }
  }

  // Back to wherever you came from (a tab, a friend page); straight to the recipes when this page was opened directly
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))

  // Save someone else's recipe (own recipes are duplicated from the recipe list)
  const handleCopy = async () => {
    if (!recipe) return
    setIsCopying(true)
    try {
      const copy = await save(recipe, shareToken)
      // Stay here and point at the saved copy
      if (copy) setRecipe({ ...recipe, savedRecipeId: copy.id })
    } finally {
      setIsCopying(false)
    }
  }

  const handleAddTag = async (tagToAdd?: string) => {
    if (!recipe || isUpdatingTags) return

    const rawTag = tagToAdd || newTag.trim()
    if (!rawTag) return

    // Normalize the tag to ensure consistent capitalization
    const tag = TagHelper.normalizeTag(rawTag)
    if (!tag || !TagHelper.isValidTag(tag)) return

    if (recipe.tags?.includes(tag)) {
      setNewTag('')
      setShowTagInput(false)
      setShowTagSuggestions(false)
      return
    }

    try {
      setIsUpdatingTags(true)
      const updatedTags = [...(recipe.tags || []), tag]
      const updatedRecipe = await apiService.updateRecipe(recipe.id, { tags: updatedTags })
      void queryClient.invalidateQueries({ queryKey: ['recipes'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })
      setRecipe(prev => mergeUpdated(prev, updatedRecipe))
      setNewTag('')
      setShowTagInput(false)
      setShowTagSuggestions(false)
      loadAvailableTags() // Refresh available tags
    } catch (err) {
      console.error('Failed to add tag:', err)
    } finally {
      setIsUpdatingTags(false)
    }
  }

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!recipe || isUpdatingTags) return

    try {
      setIsUpdatingTags(true)
      const updatedTags = recipe.tags?.filter(tag => tag !== tagToRemove) || []
      const updatedRecipe = await apiService.updateRecipe(recipe.id, { tags: updatedTags })
      void queryClient.invalidateQueries({ queryKey: ['recipes'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })
      setRecipe(prev => mergeUpdated(prev, updatedRecipe))
      loadAvailableTags() // Refresh available tags
    } catch (err) {
      console.error('Failed to remove tag:', err)
    } finally {
      setIsUpdatingTags(false)
    }
  }

  const handleTagKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (filteredTagSuggestions.length > 0 && highlightedTagIndex >= 0) {
        handleAddTag(filteredTagSuggestions[highlightedTagIndex])
      } else {
        handleAddTag()
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (filteredTagSuggestions.length > 0) {
        setHighlightedTagIndex(prev => (prev + 1) % filteredTagSuggestions.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (filteredTagSuggestions.length > 0) {
        setHighlightedTagIndex(prev => (prev - 1 + filteredTagSuggestions.length) % filteredTagSuggestions.length)
      }
    } else if (e.key === 'Escape') {
      setNewTag('')
      setShowTagInput(false)
      setShowTagSuggestions(false)
    }
  }

  const handleAddToShoppingList = async () => {
    if (!recipe || !user) return

    try {
      shoppingListButton.setLoading(true)

      const allIngredients = IngredientHelper.getAllIngredients(recipe.ingredients)

      // Get selected ingredients or all ingredients if none selected
      const ingredientsToAdd = checkedIngredients.size > 0
        ? allIngredients.filter((_, index) => checkedIngredients.has(index))
        : allIngredients

      if (ingredientsToAdd.length === 0) return

      await addRecipeItems(user.id, user.householdId, recipe, ingredientsToAdd, scale)

      // Clear selected ingredients after adding
      setCheckedIngredients(new Set())

      // Show success state
      shoppingListButton.setSuccess()
      if (offline) toast({ variant: 'info', message: "Saved. It will sync when you're online." })

    } catch (err) {
      shoppingListButton.setError()
      console.error('Failed to add ingredients to shopping list:', err)
      // Could show an error toast notification here
    }
  }

  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    if (ref.current) {
      const offset = 80 // Offset for top bar
      const elementPosition = ref.current.getBoundingClientRect().top + window.pageYOffset
      window.scrollTo({
        top: elementPosition - offset,
        behavior: 'smooth'
      })
    }
  }

  const imageSizes = recipe.imageSizes ? mapRecipeImageSizes(recipe.imageSizes) : undefined
  const servings = Math.round(recipe.servings * scale)
  const facts: { label: string; value: string }[] = [
    ...(recipe.prepTimeMinutes ? [{ label: 'Prep', value: formatMinutes(recipe.prepTimeMinutes, true) }] : []),
    ...(recipe.cookTimeMinutes ? [{ label: 'Cook', value: formatMinutes(recipe.cookTimeMinutes, true) }] : []),
    ...(recipe.totalTimeMinutes ? [{ label: 'Total', value: formatMinutes(recipe.totalTimeMinutes, true) }] : []),
    { label: 'Serves', value: String(servings) },
  ]
  const allIngredientCount = IngredientHelper.getAllIngredients(recipe.ingredients).length

  // One quiet line: author, source, where a copy came from, tags. Parts without a value are left out.
  const tags = recipe.tags ?? []
  const metaItems: ReactNode[] = []
  if (recipe.authorUsername) {
    metaItems.push(<span className="[overflow-wrap:anywhere]">by @{recipe.authorUsername}<span className="text-stone-500 dark:text-stone-400">{nameSuffix(recipe.authorUsername, recipe.authorDisplayName)}</span></span>)
  }
  if (recipe.sourceUrl) metaItems.push(<SourceAttribution sourceUrl={recipe.sourceUrl} />)
  if (recipe.copiedFrom && recipe.copiedFromName) {
    metaItems.push(
      <span>
        {recipe.copiedFromUsername ? 'Saved from' : 'Copied from'}{' '}
        <Link to={`/recipe/${recipe.copiedFrom}`} className={META_LINK}>
          {recipe.copiedFromUsername ? `@${recipe.copiedFromUsername}` : recipe.copiedFromName}
        </Link>
      </span>
    )
  }
  if (tags.length > 0) {
    metaItems.push(
      <span>
        <span className="sr-only">{CONTENT.recipeDetail.tagsLabel} </span>
        {tags.map((tag, index) => (
          <Fragment key={tag}>
            {index > 0 && ', '}
            <span className={showTagInput ? 'whitespace-nowrap' : undefined}>
              <button
                type="button"
                onClick={() => navigate(`/?${tagSearch(recipe, tag)}`)}
                className={META_LINK}
                title={CONTENT.recipeDetail.viewRecipesWithTagTitle}
              >
                {tag}
              </button>
              {showTagInput && (
                <button
                  type="button"
                  // Keep the focus in the text box, so it does not close before the click lands
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleRemoveTag(tag)}
                  disabled={isUpdatingTags || offline}
                  className="ml-0.5 inline-flex size-6 items-center justify-center rounded-sm align-middle text-stone-500 transition-colors hover:text-red-600 disabled:opacity-50 dark:text-stone-400 dark:hover:text-red-400"
                  title={offlineTitle ?? CONTENT.recipeDetail.removeTagTitle}
                  aria-label={`${CONTENT.recipeDetail.removeTagTitle}: ${tag}`}
                >
                  <XMarkIcon className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </span>
          </Fragment>
        ))}
      </span>
    )
  }
  if (recipe.canEdit && !showTagInput) {
    metaItems.push(
      <button
        type="button"
        onClick={() => setShowTagInput(true)}
        disabled={isUpdatingTags || offline}
        title={offlineTitle}
        aria-label={tags.length > 0 ? CONTENT.recipeDetail.editTags : CONTENT.recipeDetail.addTagTitle}
        className="relative whitespace-nowrap rounded-sm font-medium transition-colors before:absolute before:-inset-x-2 before:-inset-y-1 before:content-[''] hover:text-stone-900 disabled:opacity-50 dark:hover:text-stone-50"
      >
        {tags.length > 0 ? CONTENT.common.edit : `+ ${CONTENT.recipeDetail.addTagTitle}`}
      </button>
    )
  }

  return (
    <div className="px-4 pt-4 pb-24 sm:pt-6 max-w-6xl mx-auto md:pb-12">
      {cachedAt !== null && (
        <div role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          Saved copy from {new Date(cachedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
          {' · '}{waiting ? 'loading the latest version…' : 'some actions are unavailable offline'}
        </div>
      )}
      {friendCode && <FriendLinkBanner code={friendCode} returnTo={`/recipe/${recipe.id}?f=${encodeURIComponent(friendCode)}`} />}
      {/* Toolbar */}
      <div className="-mx-2 mb-4 flex items-center justify-between sm:mb-6">
        <Button variant="ghost" size="sm" icon={ArrowLeftIcon} onClick={goBack} aria-label="Back to recipes">
          <span className="hidden sm:inline">Recipes</span>
        </Button>

        <div className="flex items-center gap-0.5">
          <IconButton icon={ShareIcon} label="Share recipe" onClick={handleShare} />
          <RecipeComments
            recipeId={recipe.id}
            canComment={Boolean(recipe.canComment)}
            commentCount={recipe.commentCount ?? 0}
            own={Boolean(recipe.canEdit)}
            visibility={recipe.visibility}
            onCountChange={setCommentCount}
            offline={offline}
          />
          {user && !recipe.canEdit && (recipe.savedRecipeId ? (
            <Button variant="secondary" size="sm" icon={BookmarkSolidIcon} onClick={() => navigate(`/recipe/${recipe.savedRecipeId}`)}>
              In your recipes
            </Button>
          ) : (
            <Button variant="secondary" size="sm" icon={BookmarkIcon} title={offlineTitle} disabled={offline || isCopying} onClick={handleCopy}>
              Save to my recipes
            </Button>
          ))}
          {recipe.canEdit && (
            <>
              <IconButton
                icon={PencilIcon}
                label="Edit recipe"
                title={offlineTitle}
                disabled={offline}
                onClick={() => navigate(`/recipe/${recipe.id}/edit`)}
              />
              {recipe.sourceUrl && (
                <IconButton
                  icon={ArrowPathIcon}
                  label="Re-import from source"
                  title={offline ? offlineTitle : 'Re-import from source'}
                  disabled={offline}
                  onClick={() => navigate(`/recipe/${recipe.id}/edit?reimport=1`)}
                />
              )}
              <IconButton
                icon={TrashIcon}
                label="Delete recipe"
                variant="danger-ghost"
                title={offlineTitle}
                disabled={offline}
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Delete this recipe?',
                    description: `"${recipe.name}" will be permanently deleted.`,
                    confirmLabel: 'Delete',
                    tone: 'danger'
                  })
                  if (!ok) return
                  try {
                    await apiService.deleteRecipe(recipe.id)
                    await queryClient.invalidateQueries({ queryKey: ['recipes'] })
                    navigate('/')
                  } catch (err) {
                    toast({ variant: 'error', message: 'Failed to delete recipe: ' + (err instanceof Error ? err.message : 'Unknown error') })
                  }
                }}
              />
            </>
          )}
        </div>
      </div>

      {/* Hero: title, photo, description, facts */}
      <header
        ref={descriptionRef}
        className={`mb-8 grid gap-x-10 gap-y-5 sm:mb-10 ${recipe.image || photos.length > 0 ? 'md:grid-cols-[minmax(0,1fr)_17rem] md:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_25rem]' : ''}`}
      >
        <h1 className="font-serif text-[2rem] font-semibold leading-[1.1] tracking-[-0.02em] text-stone-900 sm:text-display dark:text-stone-50 md:col-start-1 md:row-start-1">
          {recipe.name}
        </h1>

        {(recipe.image || photos.length > 0) && (() => {
          const heroClass = 'relative block aspect-[3/2] w-full overflow-hidden rounded-xl bg-stone-100 dark:bg-stone-800 md:col-start-2 md:row-span-2 md:row-start-1 md:aspect-auto md:max-h-[25rem] md:min-h-60'
          const own = recipe.image && (
            <button type="button" onClick={openImageModal} aria-label="View full-size photo" className={recipe.image && photos.length === 0 ? heroClass : 'absolute inset-0 block'}>
              <ResponsiveImage
                src={apiService.constructImageUrl(recipe.imageSizes?.small.url || recipe.image)}
                alt={`${recipe.name} image`}
                imageSizes={imageSizes}
                blurDataUrl={recipe.blurDataUrl}
                context="detail"
                className="absolute inset-0 h-full w-full"
                fetchPriority="high"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
              />
            </button>
          )
          return photos.length === 0 ? own : <RecipeImageSlides own={own || null} photos={photos} className={heroClass} />
        })()}

        <div className="min-w-0 space-y-5 md:col-start-1 md:row-start-2">
          {(metaItems.length > 0 || showTagInput) && (
            <div
              className="text-sm leading-6 text-stone-500 dark:text-stone-400"
              onBlur={(e) => {
                if (!showTagInput) return
                // Focus moving to another control of the tag line (a remove button) keeps the editor open
                if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return
                // Delay hiding suggestions to allow clicking on them
                setTimeout(() => {
                  setShowTagSuggestions(false)
                  if (!newTag.trim()) {
                    setShowTagInput(false)
                  }
                }, 200)
              }}
            >
              {metaItems.map((item, index) => (
                <Fragment key={index}>
                  {index > 0 && '\u00a0· '}
                  {item}
                </Fragment>
              ))}
              {showTagInput && (
                <div className="relative mt-2 flex w-fit items-center gap-1">
                  <input
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={handleTagKeyDown}
                    onFocus={() => {
                      // Show suggestions when input gains focus if there are filtered suggestions
                      if (filteredTagSuggestions.length > 0) {
                        setShowTagSuggestions(true)
                      }
                    }}
                    placeholder={CONTENT.recipeDetail.addTagPlaceholder}
                    // Not disabled while saving: that would drop the focus and close the editor
                    readOnly={isUpdatingTags}
                    className={`${FIELD} h-7 w-28 !px-2 !text-xs`}
                    autoFocus
                  />
                  <IconButton
                    icon={XMarkIcon}
                    label="Cancel"
                    size="sm"
                    onClick={() => {
                      setNewTag('')
                      setShowTagInput(false)
                      setShowTagSuggestions(false)
                    }}
                    disabled={isUpdatingTags}
                  />

                  {/* Suggestions Dropdown */}
                  {showTagSuggestions && filteredTagSuggestions.length > 0 && !isUpdatingTags && (
                    <div className="absolute z-50 top-full left-0 mt-1 max-h-40 min-w-32 overflow-y-auto rounded-lg border border-stone-200 bg-surface p-1 shadow-[0_8px_24px_-12px_rgb(28_25_23/0.25)] dark:border-stone-700">
                      {filteredTagSuggestions.map((suggestion, index) => (
                        <button
                          key={suggestion}
                          type="button"
                          onMouseDown={(e) => {
                            // Prevent blur event when clicking on suggestion
                            e.preventDefault()
                          }}
                          onClick={() => handleAddTag(suggestion)}
                          className={`w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-stone-100 dark:hover:bg-stone-800 ${
                            index === highlightedTagIndex
                              ? 'bg-accent-50 text-accent-800 dark:bg-accent-500/15 dark:text-accent-200'
                              : 'text-stone-700 dark:text-stone-300'
                          }`}
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {recipe.description && <TruncatedDescription text={recipe.description} />}

          <dl className="flex flex-wrap gap-x-8 gap-y-3 border-y border-stone-200 py-3.5 dark:border-stone-800">
            {facts.map(({ label, value }) => (
              <div key={label}>
                <dt className="text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-stone-500 dark:text-stone-400">{label}</dt>
                <dd className="mt-0.5 font-serif text-lg font-semibold tabular-nums text-stone-900 dark:text-stone-50">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </header>

      {/* Image Modal */}
      {recipe.image && showImageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8">
          <div className="fixed inset-0 bg-stone-950/85" onClick={closeImageModal} />
          <div className="relative z-50 flex items-center justify-center">
            <IconButton
              icon={XMarkIcon}
              label="Close image"
              variant="secondary"
              onClick={closeImageModal}
              className="!absolute right-3 top-3 z-50 !rounded-full"
            />
            <ResponsiveImage
              src={apiService.constructImageUrl(recipe.image)}
              alt={`${recipe.name} full size`}
              imageSizes={imageSizes}
              blurDataUrl={recipe.blurDataUrl}
              context="detail"
              loading="eager"
              className="flex items-center justify-center max-h-[90dvh] max-w-[90vw] rounded-xl bg-black overflow-hidden"
              imageClassName="!w-auto !h-auto max-h-[90dvh] max-w-[90vw] object-contain"
              objectFit="contain"
              disableAspectRatio
              onClick={(e) => e?.stopPropagation()}
            />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
        {/* Instructions */}
        <section className="lg:order-1" ref={instructionsRef} aria-labelledby="instructions-heading">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
            <h2 id="instructions-heading" className="text-heading text-stone-900 dark:text-stone-50">Instructions</h2>
            {completedSteps.size > 0 && (
              <Button variant="ghost" size="sm" icon={ArrowPathIcon} onClick={() => setCompletedSteps(new Set())} aria-label="Reset steps" title="Reset steps">
                Reset
              </Button>
            )}
          </div>

          <div className="divide-y divide-stone-200/70 dark:divide-stone-800/80">
            {recipe.instructions.map((instruction, index) => {
              // Check if this instruction is purely a header
              if (TextHeaderParser.isPureHeader(instruction)) {
                return (
                  <div key={index} className="pt-6 pb-1">
                    <TextWithHeaders
                      text={instruction}
                      className="font-serif text-lg font-semibold text-stone-900 dark:text-stone-50"
                    />
                  </div>
                )
              }

              // Calculate step number by counting non-header instructions before this one
              const stepNumber = recipe.instructions
                .slice(0, index)
                .filter(inst => !TextHeaderParser.isPureHeader(inst))
                .length + 1

              const displayInstruction = stripStepMarker(instruction)

              return (
                <InstructionStep
                  key={index}
                  instruction={displayInstruction}
                  stepNumber={stepNumber}
                  isCompleted={completedSteps.has(index)}
                  onToggle={() => toggleStep(index)}
                />
              )
            })}
          </div>
        </section>

        {/* Ingredients Sidebar */}
        <aside className="lg:order-2 lg:sticky lg:top-24 lg:h-fit" ref={ingredientsRef} aria-labelledby="ingredients-heading">
          <div className="rounded-xl border border-stone-200 bg-surface p-5 dark:border-stone-800 sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="ingredients-heading" className="text-heading text-stone-900 dark:text-stone-50">Ingredients</h2>
              <div className="relative" ref={scaleMenuRef}>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={ScaleIcon}
                  onClick={() => setShowScaleMenu(!showScaleMenu)}
                  aria-haspopup="listbox"
                  aria-expanded={showScaleMenu}
                  aria-label={`Scale recipe, currently ${scaleOptions.find(o => o.value === scale)?.label ?? `${scale}x`}`}
                  className="tabular-nums"
                >
                  {scaleOptions.find(o => o.value === scale)?.label ?? `${scale}x`}
                  <ChevronDownIcon className="!size-3.5 opacity-60" aria-hidden="true" />
                </Button>

                {showScaleMenu && (
                  <div className="absolute right-0 z-30 mt-1.5 w-28 rounded-lg border border-stone-200 bg-surface p-1 shadow-[0_8px_24px_-12px_rgb(28_25_23/0.25)] dark:border-stone-700">
                    {scaleOptions.map(option => (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() => handleScaleChange(option.value)}
                        className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm tabular-nums hover:bg-stone-100 dark:hover:bg-stone-800 ${
                          scale === option.value ? 'font-semibold text-accent-700 dark:text-accent-300' : 'text-stone-800 dark:text-stone-100'
                        }`}
                      >
                        <span>{option.label}</span>
                        {scale === option.value && <CheckIcon className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mb-2 flex items-center justify-between border-b border-stone-200 pb-2 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
              <span className="tabular-nums">
                {allIngredientCount} {allIngredientCount === 1 ? 'item' : 'items'}
                {checkedIngredients.size > 0 && ` · ${checkedIngredients.size} selected`}
              </span>
              <button
                type="button"
                onClick={() => {
                  const allIngredients = IngredientHelper.getAllIngredients(recipe.ingredients);
                  const allIndices = new Set<number>(allIngredients.map((_, index) => index));
                  const nextChecked = checkedIngredients.size === allIngredients.length ? new Set<number>() : allIndices
                  setCheckedIngredients(nextChecked);
                  shoppingListButton.reset()
                }}
                className="rounded-sm font-medium text-stone-600 underline decoration-stone-300 underline-offset-4 hover:text-stone-900 dark:text-stone-300 dark:decoration-stone-600 dark:hover:text-stone-50"
              >
                {checkedIngredients.size === allIngredientCount ? 'Deselect All' : 'Select All'}
              </button>
            </div>

            <div>
              {IngredientHelper.isCategorized(recipe.ingredients) ? (
                // Render categorized ingredients
                (recipe.ingredients as IngredientCategory[]).map((category, categoryIndex) => (
                  <div key={categoryIndex}>
                    {category.category && (
                      <h3 className="mt-4 mb-1 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-stone-500 first:mt-2 dark:text-stone-400">
                        {category.category}
                      </h3>
                    )}
                    <div>
                      {category.items.map((ingredient, itemIndex) => {
                        const flatIndex = IngredientHelper.getAllIngredients(recipe.ingredients.slice(0, categoryIndex))
                          .length + itemIndex;
                        return (
                          <IngredientItem
                            key={`${categoryIndex}-${itemIndex}`}
                            ingredient={ingredient}
                            isChecked={checkedIngredients.has(flatIndex)}
                            onToggle={() => toggleIngredient(flatIndex)}
                            scale={scale}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))
              ) : (
                // Render flat ingredients (backward compatibility)
                (recipe.ingredients as string[]).map((ingredient, index) => (
                  <IngredientItem
                    key={index}
                    ingredient={ingredient}
                    isChecked={checkedIngredients.has(index)}
                    onToggle={() => toggleIngredient(index)}
                    scale={scale}
                  />
                ))
              )}
            </div>

            {/* Add to Shopping List Button */}
            {user && (
              <Button
                variant="primary"
                fullWidth
                onClick={handleAddToShoppingList}
                disabled={shoppingListButton.isLoading}
                className="mt-5"
                title={checkedIngredients.size > 0 ? `Add ${checkedIngredients.size} selected ingredients to shopping list` : `Add all ${allIngredientCount} ingredients to shopping list`}
              >
                {getShoppingListButtonContent(
                  shoppingListButton.isLoading,
                  shoppingListButton.justAdded,
                  checkedIngredients
                )}
              </Button>
            )}

            <p className="mt-4 text-xs text-stone-500 dark:text-stone-400">
              Added {new Date(recipe.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
            </p>
          </div>
        </aside>
      </div>

      {/* Chef's Notes Section */}
      <section className="mt-14 border-t border-stone-200 pt-8 dark:border-stone-800" ref={notesRef} aria-labelledby="notes-heading">
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="notes-heading" className="flex items-center gap-2.5 text-heading text-stone-900 dark:text-stone-50">
              <SparklesIcon className="h-5 w-5 text-accent-600 dark:text-accent-400" aria-hidden="true" />
              Chef's Notes
            </h2>
            {recipe.canEdit && (
              <Button
                variant={recipe.aiEnhancedNotes ? (recipe.aiNotesStale ? 'secondary' : 'ghost') : 'secondary'}
                size={recipe.aiEnhancedNotes ? 'sm' : 'md'}
                icon={recipe.aiEnhancedNotes ? ArrowPathIcon : SparklesIcon}
                loading={isEnhancing}
                onClick={handleEnhanceRecipe}
                disabled={offline}
                title={offlineTitle}
              >
                {recipe.aiEnhancedNotes
                  ? (isEnhancing ? 'Regenerating...' : 'Regenerate')
                  : (isEnhancing ? 'Enhancing...' : 'Enhance with AI')}
              </Button>
            )}
          </div>

          {isEnhancing && (
            <p role="status" aria-live="polite" className="mb-4 text-sm text-stone-500 dark:text-stone-400">
              {getStageText('enhance', enhanceElapsed)} {enhanceElapsed}s
              {showBackupNotice(enhanceElapsed) && <span className="block">{STILL_WORKING_MESSAGE}</span>}
            </p>
          )}

          {recipe.aiEnhancedNotes && recipe.aiNotesStale && recipe.canEdit && (
            <p className="mb-4 text-sm text-stone-500 dark:text-stone-400">
              This recipe was re-imported after these notes were generated.
            </p>
          )}

          {enhancementError && (
            <AlertBanner
              variant="error"
              description={enhancementError}
              onDismiss={() => setEnhancementError(null)}
              className="mb-4"
              isCompact
            />
          )}

          {recipe.aiEnhancedNotes ? (
            <ChefNotes raw={recipe.aiEnhancedNotes} updatedAt={recipe.updatedAt} />
          ) : (
            <div className="max-w-[65ch]">
              <p className="text-stone-700 dark:text-stone-300 mb-1">
                Get AI-powered cooking tips, variations, and chef's insights for this recipe.
              </p>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                Enhance this recipe with professional chef knowledge and traditional cooking wisdom.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Mobile Bottom Navigation */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-surface border-t border-stone-200 dark:border-stone-800 z-40 safe-area-inset-bottom">
        <div className="flex items-stretch">
          <button
            onClick={() => scrollToSection(descriptionRef)}
            className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-stone-500 transition-colors hover:text-stone-900 active:text-accent-700 dark:text-stone-400 dark:hover:text-stone-50"
          >
            <DocumentDuplicateIcon className="w-4 h-4" />
            <span className="text-[0.6875rem] font-medium">Info</span>
          </button>
          <button
            onClick={() => scrollToSection(instructionsRef)}
            className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-stone-500 transition-colors hover:text-stone-900 active:text-accent-700 dark:text-stone-400 dark:hover:text-stone-50"
          >
            <ClockIcon className="w-4 h-4" />
            <span className="text-[0.6875rem] font-medium">Steps</span>
          </button>
          <button
            onClick={() => scrollToSection(ingredientsRef)}
            className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-stone-500 transition-colors hover:text-stone-900 active:text-accent-700 dark:text-stone-400 dark:hover:text-stone-50"
          >
            <ShoppingBagIcon className="w-4 h-4" />
            <span className="text-[0.6875rem] font-medium">Ingr.</span>
          </button>
          <button
            onClick={() => scrollToSection(notesRef)}
            className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-stone-500 transition-colors hover:text-stone-900 active:text-accent-700 dark:text-stone-400 dark:hover:text-stone-50"
          >
            <SparklesIcon className="w-4 h-4" />
            <span className="text-[0.6875rem] font-medium">Notes</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default RecipeDetailPage