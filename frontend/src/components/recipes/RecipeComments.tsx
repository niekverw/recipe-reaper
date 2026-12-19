import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChatBubbleLeftIcon, EllipsisVerticalIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { apiService, type RecipeComment } from '../../services/api'
import { useFriends } from '../../hooks/useFriends'
import { queryKeys } from '../../query/keys'
import { formatRelativeTime } from '../../offline/relativeTime'
import { Button, IconButton, buttonClass } from '../ui/Button'
import { FIELD, FIELD_AREA } from '../ui/fieldStyles'

const MAX_LENGTH = 1000

/** The "Delete" menu of one comment. Opens beside the button so the list never clips it. */
function CommentMenu({ onDelete, busy }: { onDelete: () => void; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  return (
    <div
      ref={wrapRef}
      className="relative shrink-0"
      // Escape closes this menu only, not the dialog around it
      onKeyDown={(e) => {
        if (open && (e.key === 'Escape' || e.key === 'Tab')) {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            buttonRef.current?.focus()
          }
          setOpen(false)
        }
      }}
    >
      <IconButton
        ref={buttonRef}
        icon={EllipsisVerticalIcon}
        label="Comment actions"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(o => !o)}
      />
      {open && (
        <div role="menu" aria-label="Comment actions" className="absolute right-full top-0 z-20 mr-1 w-48 rounded-xl border border-stone-200 bg-surface p-1 shadow-[0_8px_24px_-12px_rgb(28_25_23/0.25)] dark:border-stone-700 dark:shadow-none">
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onDelete() }}
            className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-red-700 hover:bg-stone-100 focus-visible:bg-stone-100 focus-visible:outline-none dark:text-red-400 dark:hover:bg-stone-800 dark:focus-visible:bg-stone-800"
          >
            <TrashIcon className="size-[1.125rem]" aria-hidden="true" />
            Delete
          </button>
        </div>
      )}
    </div>
  )
}

/** The comment list and the text box. Mounted only while the dialog is open. */
function CommentsBody({ recipeId, onCountChange }: { recipeId: string; onCountChange: (count: number) => void }) {
  const queryClient = useQueryClient()
  const key = queryKeys.comments(recipeId)
  const query = useQuery({ queryKey: key, queryFn: () => apiService.getComments(recipeId), gcTime: 0 })
  const [text, setText] = useState('')
  const [posting, setPosting] = useState(false)
  const postingRef = useRef(false)
  const [postError, setPostError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const comments = query.data

  useEffect(() => {
    if (comments) onCountChange(comments.length)
  }, [comments, onCountChange])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || postingRef.current) return
    postingRef.current = true
    setPosting(true)
    setPostError(null)
    try {
      const comment = await apiService.addComment(recipeId, body)
      queryClient.setQueryData<RecipeComment[]>(key, old => [...(old ?? []), comment])
      void queryClient.invalidateQueries({ queryKey: queryKeys.feed })
      setText('')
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

  return (
    <>
      <div className="mt-4 min-h-24 flex-1 overflow-y-auto" aria-live="polite">
        {query.isPending ? (
          <p className="text-sm text-stone-500 dark:text-stone-400">Loading comments...</p>
        ) : query.isError ? (
          <div role="alert" className="space-y-2">
            <p className="text-sm text-red-700 dark:text-red-400">
              {query.error instanceof Error ? query.error.message : 'Could not load comments'}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>Try again</Button>
          </div>
        ) : comments!.length === 0 ? (
          <p className="text-sm text-stone-500 dark:text-stone-400">No comments yet.</p>
        ) : (
          <ul className="space-y-4">
            {comments!.map(c => (
              <li key={c.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-medium text-stone-900 dark:text-stone-50">@{c.username}</span>
                    <span className="text-stone-500 dark:text-stone-400"> · {formatRelativeTime(new Date(c.createdAt).getTime())}</span>
                  </p>
                  {/* Plain text: rendered as a text node, never as HTML */}
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-stone-800 dark:text-stone-200">{c.body}</p>
                </div>
                {c.canDelete && <CommentMenu onDelete={() => void remove(c.id)} busy={deletingId === c.id} />}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={submit} className="mt-4 shrink-0 space-y-2">
        <label htmlFor="comment-text" className="sr-only">Write a comment</label>
        <textarea
          id="comment-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          maxLength={MAX_LENGTH}
          placeholder="Write a comment"
          className={`${FIELD} ${FIELD_AREA} resize-none`}
        />
        {postError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{postError}</p>}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={posting} disabled={!text.trim()}>Post</Button>
        </div>
      </form>
    </>
  )
}

interface RecipeCommentsProps {
  recipeId: string
  /** The server says this viewer may read and write comments */
  canComment: boolean
  commentCount: number
  onCountChange: (count: number) => void
  offline: boolean
}

/**
 * Comments on the recipe detail page: an icon button for the toolbar (with the count when there are comments)
 * and the modal it opens. `/recipe/:id#comments` opens the modal at once.
 * The icon is hidden for people who may not comment, and when your household has no friends and there is
 * nothing to read yet.
 */
export function RecipeComments({ recipeId, canComment, commentCount, onCountChange, offline }: RecipeCommentsProps) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  // Only needed to decide whether to show an icon for a recipe without comments
  const friends = useFriends(canComment && commentCount === 0)
  const visible = canComment && !offline && (commentCount > 0 || (friends.data?.friends.length ?? 0) > 0)

  useEffect(() => {
    if (canComment && hash === '#comments') setOpen(true)
  }, [canComment, hash])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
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
        className="m-auto w-[calc(100vw-2rem)] max-w-lg rounded-2xl border border-stone-200 bg-surface p-0 text-stone-900 shadow-[0_16px_40px_-16px_rgb(28_25_23/0.35)] backdrop:bg-stone-950/45 dark:border-stone-700 dark:text-stone-100"
      >
        {open && (
          <div className="flex max-h-[85dvh] flex-col p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 id="comments-dialog-title" className="text-heading">Comments</h2>
              <IconButton icon={XMarkIcon} label="Close comments" onClick={close} />
            </div>
            <CommentsBody recipeId={recipeId} onCountChange={onCountChange} />
          </div>
        )}
      </dialog>
    </>
  )
}
