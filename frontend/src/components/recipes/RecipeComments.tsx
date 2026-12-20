import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { nameSuffix } from '../../utils/displayNameSuffix'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpIcon, ChatBubbleLeftIcon, PhotoIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { apiService, type RecipeComment, type Visibility } from '../../services/api'
import { queryKeys } from '../../query/keys'
import { formatRelativeTime } from '../../offline/relativeTime'
import { Button, IconButton, Spinner, buttonClass } from '../ui/Button'
import { OneItemMenu } from '../ui/OneItemMenu'
import { CommentPhoto } from './CommentPhoto'
import { COMMENT_EMOJI, COMMENT_MAX_LENGTH, CommentText, EMOJI_FONT_CLASS, EmojiIcon, insertEmoji, loadEmojiFont, type EmojiKind } from './commentEmoji'

/**
 * Who can read the comments (backend canCommentOnRecipe): the recipe's household and that household's friends,
 * and only while the recipe itself is visible to them. A Household recipe is therefore household-only.
 */
export function commentAudienceText(own: boolean, visibility: Visibility): string {
  if (!own) return "Only this recipe's household and its friends can see this"
  return visibility === 'household' ? 'Only your household can see this' : 'Your household and friends can see this'
}

/** How long a finger rests on an emoji button before its name shows */
const LONG_PRESS_MS = 450

/**
 * One quick-emoji button. Its name shows as a `title` on hover with a mouse; touch screens show no title, so a long
 * press shows the name in a small label above the button instead (and then does not insert the emoji).
 */
function EmojiButton({ kind, name, align, onPick }: { kind: EmojiKind; name: string; align: 'start' | 'center'; onPick: () => void }) {
  const [showName, setShowName] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const longPressed = useRef(false)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      // Keeps the cursor and focus in the text box when tapped with a mouse or finger
      onMouseDown={(ev) => ev.preventDefault()}
      onPointerDown={(ev) => {
        longPressed.current = false
        window.clearTimeout(timer.current)
        setShowName(false)
        if (ev.pointerType !== 'touch') return
        timer.current = window.setTimeout(() => { longPressed.current = true; setShowName(true) }, LONG_PRESS_MS)
      }}
      onPointerUp={() => {
        window.clearTimeout(timer.current)
        // The name stays a moment after lifting the finger
        if (longPressed.current) timer.current = window.setTimeout(() => setShowName(false), 1500)
      }}
      onPointerCancel={() => { window.clearTimeout(timer.current); setShowName(false) }}
      // No copy/share menu on long press
      onContextMenu={(ev) => ev.preventDefault()}
      onClick={() => {
        if (longPressed.current) { longPressed.current = false; return }
        onPick()
      }}
      className="relative flex size-9 select-none items-center justify-center rounded-full text-stone-500 transition-[color,background-color,transform] duration-150 [-webkit-touch-callout:none] hover:bg-stone-900/[0.05] hover:text-stone-900 active:scale-90 motion-reduce:transition-none motion-reduce:active:scale-100 pointer-coarse:size-10 dark:text-stone-400 dark:hover:bg-white/[0.07] dark:hover:text-stone-50"
    >
      <EmojiIcon kind={kind} className="size-[1.375rem]" />
      {showName && (
        <span aria-hidden="true" className={`pointer-events-none absolute bottom-full z-10 mb-1.5 whitespace-nowrap rounded-md bg-stone-900 px-2 py-1 text-xs text-white shadow-md dark:bg-stone-100 dark:text-stone-900 ${align === 'start' ? 'left-0' : 'left-1/2 -translate-x-1/2'}`}>
          {name}
        </span>
      )}
    </button>
  )
}

/** Text box height: grows with the text from one line up to this, then scrolls */
const BOX_MAX_PX = 128

/** The comment list and the composer. Mounted only while the dialog is open. */
function CommentsBody({ recipeId, audience, onCountChange }: { recipeId: string; audience: string; onCountChange: (count: number) => void }) {
  const queryClient = useQueryClient()
  const key = queryKeys.comments(recipeId)
  const query = useQuery({ queryKey: key, queryFn: () => apiService.getComments(recipeId), gcTime: 0 })
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const scrollDownRef = useRef(false)
  const caretRef = useRef<number | null>(null)
  const [posting, setPosting] = useState(false)
  const postingRef = useRef(false)
  const [postError, setPostError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const comments = query.data

  // A small preview of the chosen photo
  useEffect(() => {
    if (!photo) { setPreview(null); return }
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  // The text box draws the custom emoji with a small font: load it now, before the first emoji is typed
  useEffect(loadEmojiFont, [])

  useEffect(() => {
    if (comments) onCountChange(comments.length)
    // After posting: show the new comment at the end of the list
    if (scrollDownRef.current && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
      scrollDownRef.current = false
    }
  }, [comments, onCountChange])

  // After an emoji was inserted: put the caret behind it and keep the focus in the text box
  useEffect(() => {
    if (caretRef.current === null) return
    const box = textRef.current
    if (box) {
      box.focus()
      box.setSelectionRange(caretRef.current, caretRef.current)
    }
    caretRef.current = null
  }, [text])

  // Grow the text box with its content (one line when empty)
  useLayoutEffect(() => {
    const box = textRef.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${Math.min(box.scrollHeight, BOX_MAX_PX)}px`
  }, [text])

  const addEmoji = (char: string) => {
    const box = textRef.current
    const result = insertEmoji(text, box?.selectionStart ?? text.length, box?.selectionEnd ?? text.length, char)
    box?.focus()
    if (!result) return
    caretRef.current = result.caret
    setText(result.text)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if ((!body && !photo) || postingRef.current) return
    postingRef.current = true
    setPosting(true)
    setPostError(null)
    try {
      const comment = await (photo ? apiService.addComment(recipeId, body, photo) : apiService.addComment(recipeId, body))
      queryClient.setQueryData<RecipeComment[]>(key, old => [...(old ?? []), comment])
      void queryClient.invalidateQueries({ queryKey: queryKeys.feed })
      setText('')
      setPhoto(null)
      scrollDownRef.current = true
    } catch (err) {
      // The typed text stays so it can be sent again
      setPostError(err instanceof Error ? err.message : 'Could not post your comment')
    } finally {
      postingRef.current = false
      setPosting(false)
    }
  }

  const remove = async (id: string) => {
    setDeletingId(id)
    setPostError(null)
    try {
      await apiService.deleteComment(id)
      queryClient.setQueryData<RecipeComment[]>(key, old => old?.filter(c => c.id !== id))
      void queryClient.invalidateQueries({ queryKey: queryKeys.feed })
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Could not delete the comment')
    } finally {
      setDeletingId(null)
    }
  }

  const canPost = text.trim() !== '' || photo !== null

  return (
    <>
      {/* The list fades out at its lower edge instead of a line above the composer */}
      <div ref={listRef} className="-mx-4 min-h-24 flex-1 overflow-y-auto px-4 [mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)] sm:-mx-6 sm:px-6" aria-live="polite">
        {query.isPending ? (
          <p className="py-8 text-center text-sm text-stone-500 dark:text-stone-400">Loading comments...</p>
        ) : query.isError ? (
          <div role="alert" className="space-y-2 py-4">
            <p className="text-sm text-red-700 dark:text-red-400">
              {query.error instanceof Error ? query.error.message : 'Could not load comments'}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>Try again</Button>
          </div>
        ) : comments!.length === 0 ? (
          <p className="py-8 text-center text-sm text-stone-500 dark:text-stone-400">No comments or notes yet.</p>
        ) : (
          <ul className="space-y-5 pb-6">
            {comments!.map(c => (
              <li key={c.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[0.8125rem] leading-5">
                    <span className="font-medium text-stone-900 dark:text-stone-50">@{c.username}</span>
                    <span className="text-stone-500 dark:text-stone-400">{nameSuffix(c.username, c.displayName)}</span>
                    <span className="text-stone-500 dark:text-stone-400"> · {formatRelativeTime(new Date(c.createdAt).getTime())}</span>
                  </p>
                  {/* Plain text: rendered as a text node, never as HTML */}
                  {c.body && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-[1.375rem] text-stone-800 dark:text-stone-200"><CommentText text={c.body} allowLarge /></p>}
                  {c.imageUrl && <CommentPhoto imageUrl={c.imageUrl} alt={`Photo by @${c.username}`} caption={`@${c.username}${nameSuffix(c.username, c.displayName)}`} />}
                </div>
                {c.canDelete && <OneItemMenu label="Comment actions" itemLabel="Delete" itemIcon={TrashIcon} size="sm" placement="beside"
                  onSelect={() => void remove(c.id)} busy={deletingId === c.id} />}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={submit} className="shrink-0 pt-3">
        {postError && <p role="alert" className="mb-2 text-sm text-red-700 dark:text-red-400">{postError}</p>}
        {/* Quick emoji: small and quiet, tight above the text box */}
        <div role="group" aria-label="Add an emoji" className="-ml-1.5 mb-1 flex">
          {COMMENT_EMOJI.map((e, i) => (
            <EmojiButton key={e.kind} kind={e.kind} name={e.name} align={i < 2 ? 'start' : 'center'} onPick={() => addEmoji(e.char)} />
          ))}
        </div>
        {preview && (
          <div className="relative mb-2 ml-0.5 size-16 w-fit">
            <img src={preview} alt="Photo to post" className="size-16 rounded-xl object-cover" />
            <button type="button" aria-label="Remove photo" onClick={() => setPhoto(null)}
              className="absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full bg-stone-900 text-white shadow dark:bg-stone-100 dark:text-stone-900">
              <XMarkIcon aria-hidden="true" className="size-4" />
            </button>
          </div>
        )}
        {/* One rounded field: the text box with the send button inside it */}
        <div className="flex items-end gap-1 rounded-[1.25rem] bg-surface py-1 pl-1 pr-1 ring-1 ring-inset ring-stone-300 transition-shadow focus-within:ring-2 focus-within:ring-accent-600 dark:ring-stone-700 dark:focus-within:ring-accent-400">
          {/* No capture attribute: phones offer both the library and the camera */}
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Choose a photo"
            onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); e.target.value = '' }} />
          <IconButton icon={PhotoIcon} label="Add a photo" size="sm" className="self-end !rounded-full" onClick={() => fileRef.current?.click()} />
          <label htmlFor="comment-text" className="sr-only">Write a comment</label>
          <textarea
            id="comment-text"
            ref={textRef}
            value={text}
            // The server counts code points, so the limit is applied the same way (not with maxLength)
            onChange={(e) => setText([...e.target.value].slice(0, COMMENT_MAX_LENGTH).join(''))}
            // Enter makes a new line (comments can be notes); Ctrl/Cmd+Enter posts
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }}
            rows={1}
            placeholder="Write a comment or note"
            className={`${EMOJI_FONT_CLASS} my-0.5 block min-h-8 flex-1 resize-none self-center border-0 bg-transparent p-0 py-1.5 text-sm leading-5 text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-0 dark:text-stone-100 dark:placeholder:text-stone-500`}
          />
          <button
            type="submit"
            aria-label="Post"
            title="Post"
            disabled={!canPost || posting}
            aria-busy={posting || undefined}
            className={buttonClass({ variant: canPost ? 'primary' : 'ghost', size: 'sm', iconOnly: true, className: '!rounded-full' })}
          >
            {posting ? <Spinner /> : <ArrowUpIcon aria-hidden="true" className="stroke-2" />}
          </button>
        </div>
        <p className="mt-2 px-0.5 text-xs text-stone-500 dark:text-stone-400">{audience}</p>
      </form>
    </>
  )
}

interface RecipeCommentsProps {
  recipeId: string
  /** The server says this viewer may read and write comments */
  canComment: boolean
  commentCount: number
  /** The recipe belongs to the viewer's household */
  own: boolean
  visibility: Visibility
  onCountChange: (count: number) => void
  offline: boolean
}

/**
 * Comments on the recipe detail page: an icon button for the toolbar (with the count when there are comments)
 * and the modal it opens. `/recipe/:id#comments` opens the modal at once.
 * The icon is hidden for people who may not comment (and offline); on your household's recipes it is always
 * there, so comments can serve as notes.
 */
export function RecipeComments({ recipeId, canComment, commentCount, own, visibility, onCountChange, offline }: RecipeCommentsProps) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  const visible = canComment && !offline

  useEffect(() => {
    if (canComment && hash === '#comments') setOpen(true)
  }, [canComment, hash])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
      // Not the close button (a ring around it at open). With a mouse: the text box, ready to type.
      // On touch screens: the sheet itself, so the on-screen keyboard does not cover the comments.
      const typeHere = window.matchMedia?.('(pointer: fine)').matches
      const box = dialog.querySelector<HTMLTextAreaElement>('#comment-text')
      if (typeHere && box) box.focus()
      else panelRef.current?.focus()
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
      buttonRef.current?.focus()
    }
  }, [open])

  const close = () => {
    setOpen(false)
    // Drop #comments from this history entry (no new entry), so Back still leaves the page and a reload doesn't reopen it
    if (hash === '#comments') navigate({ pathname, search }, { replace: true })
  }

  const label = commentCount > 0 ? `Comments (${commentCount})` : 'Comments'

  return (
    <>
      {visible && (
        <button
          ref={buttonRef}
          type="button"
          aria-label={label}
          title={label}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={buttonClass({ variant: 'ghost', iconOnly: commentCount === 0, className: commentCount > 0 ? 'gap-1 !px-2' : '' })}
        >
          <ChatBubbleLeftIcon aria-hidden="true" />
          {commentCount > 0 && <span className="text-[0.8125rem] tabular-nums">{commentCount}</span>}
        </button>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby="comments-dialog-title"
        onCancel={(e) => { e.preventDefault(); close() }}
        onClick={(e) => { if (e.target === dialogRef.current) close() }}
        // Phones: a sheet from the bottom edge. From sm: a centred modal like the app's other dialogs.
        className="mx-0 mb-0 mt-auto w-full max-w-none rounded-t-2xl border-t border-stone-200 bg-surface p-0 text-stone-900 shadow-[0_-8px_32px_-16px_rgb(28_25_23/0.3)] backdrop:bg-stone-950/45 dark:border-stone-700 dark:text-stone-100 motion-safe:transition-[translate,opacity] motion-safe:duration-200 motion-safe:ease-out motion-safe:open:starting:translate-y-8 motion-safe:open:starting:opacity-0 sm:m-auto sm:w-[calc(100vw-2rem)] sm:max-w-lg sm:rounded-2xl sm:border sm:shadow-[0_16px_40px_-16px_rgb(28_25_23/0.35)] sm:motion-safe:open:starting:translate-y-2"
      >
        {open && (
          <div ref={panelRef} tabIndex={-1} className="flex max-h-[85dvh] flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 outline-none sm:max-h-[80dvh] sm:px-6 sm:pb-5 sm:pt-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="comments-dialog-title" className="text-heading">Comments</h2>
              <IconButton icon={XMarkIcon} label="Close comments" onClick={close} className="-mr-2" />
            </div>
            <CommentsBody recipeId={recipeId} audience={commentAudienceText(own, visibility)} onCountChange={onCountChange} />
          </div>
        )}
      </dialog>
    </>
  )
}
