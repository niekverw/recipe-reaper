import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChatBubbleLeftIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { apiService, type RecipeComment, type Visibility } from '../../services/api'
import { queryKeys } from '../../query/keys'
import { formatRelativeTime } from '../../offline/relativeTime'
import { Button, IconButton, buttonClass } from '../ui/Button'
import { OneItemMenu } from '../ui/OneItemMenu'
import { FIELD, FIELD_AREA } from '../ui/fieldStyles'
import { COMMENT_EMOJI, COMMENT_MAX_LENGTH, CommentText, EmojiIcon, insertEmoji } from './commentEmoji'

/** The comment list and the text box. Mounted only while the dialog is open. */
/**
 * Who can read the comments (backend canCommentOnRecipe): the recipe's household and that household's friends,
 * and only while the recipe itself is visible to them. A Household recipe is therefore household-only.
 */
export function commentAudienceText(own: boolean, visibility: Visibility): string {
  if (!own) return "Only this recipe's household and its friends can see this"
  return visibility === 'household' ? 'Only your household can see this' : 'Your household and friends can see this'
}

function CommentsBody({ recipeId, audience, onCountChange }: { recipeId: string; audience: string; onCountChange: (count: number) => void }) {
  const queryClient = useQueryClient()
  const key = queryKeys.comments(recipeId)
  const query = useQuery({ queryKey: key, queryFn: () => apiService.getComments(recipeId), gcTime: 0 })
  const [text, setText] = useState('')
  const textRef = useRef<HTMLTextAreaElement>(null)
  const caretRef = useRef<number | null>(null)
  const [posting, setPosting] = useState(false)
  const postingRef = useRef(false)
  const [postError, setPostError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const comments = query.data

  useEffect(() => {
    if (comments) onCountChange(comments.length)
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
          <p className="text-sm text-stone-500 dark:text-stone-400">No comments or notes yet.</p>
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
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-stone-800 dark:text-stone-200"><CommentText text={c.body} allowLarge /></p>
                </div>
                {c.canDelete && <OneItemMenu label="Comment actions" itemLabel="Delete" itemIcon={TrashIcon} size="sm" placement="beside"
                  onSelect={() => void remove(c.id)} busy={deletingId === c.id} />}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={submit} className="mt-4 shrink-0 space-y-2">
        <p className="text-sm text-stone-500 dark:text-stone-400">{audience}</p>
        <div role="group" aria-label="Add an emoji" className="grid grid-cols-7">
          {COMMENT_EMOJI.map(e => (
            <button
              key={e.kind}
              type="button"
              aria-label={e.name}
              title={e.name}
              // Keeps the cursor and focus in the text box when tapped with a mouse or finger
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => addEmoji(e.char)}
              className="flex h-10 items-center justify-center rounded-lg text-stone-600 transition-colors hover:bg-stone-900/[0.05] hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 dark:text-stone-300 dark:hover:bg-white/[0.07] dark:hover:text-stone-50 dark:focus-visible:ring-accent-400"
            >
              <EmojiIcon kind={e.kind} className="size-6" />
            </button>
          ))}
        </div>
        <label htmlFor="comment-text" className="sr-only">Write a comment</label>
        <textarea
          id="comment-text"
          ref={textRef}
          value={text}
          // The server counts code points, so the limit is applied the same way (not with maxLength)
          onChange={(e) => setText([...e.target.value].slice(0, COMMENT_MAX_LENGTH).join(''))}
          rows={2}
          placeholder="Write a comment or note"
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
            <CommentsBody recipeId={recipeId} audience={commentAudienceText(own, visibility)} onCountChange={onCountChange} />
          </div>
        )}
      </dialog>
    </>
  )
}
