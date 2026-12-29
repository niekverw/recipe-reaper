import { useState, useEffect, useRef, ChangeEvent, FormEvent } from 'react'
import { markFirstRecipeSaved } from '../../pwa/installPrompt'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { apiService, Recipe, CreateRecipeData, Visibility } from '../../services/api'
import { ApiError } from '../../offline/errors'
import { useAuth } from '../../contexts/AuthContext'
import { useOptionalOffline } from '../../contexts/OfflineContext'
import { IngredientHelper } from '../../utils/ingredientHelper'
import { isOurUploadedImage, deleteUploadedImage } from '../../utils/imageUtils'
import AlertBanner from '../../components/AlertBanner'
import LayoutHeader from './components/LayoutHeader'
import ImportRecipeCard from './components/ImportRecipeCard'
import BasicInfoSection from './components/BasicInfoSection'
import IngredientsSection from './components/IngredientsSection'
import InstructionsSection from './components/InstructionsSection'
import AdditionalDetailsSection from './components/AdditionalDetailsSection'
import PrivacyAndTagsSection from './components/PrivacyAndTagsSection'
import ActionButtons from './components/ActionButtons'
import BottomActionBar from './components/BottomActionBar'
import ChangesDialog from './components/ChangesDialog'
import { getFormChanges } from './utils/formChanges'
import { useBookmarkletTip } from './hooks/useBookmarkletTip'
import { RecipeFormData } from './types'
import { BOOKMARKLET_HREF } from './constants/bookmarklet'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { useRecipeDraft } from './hooks/useRecipeDraft'
import { Button, Spinner } from '../../components/ui/Button'
import { useToast } from '../../components/ui/Toast'
import AiProgressDialog from '../../components/AiProgressDialog'
import { type AiProgressKind, IMPORT_TIMEOUT_MS, ImportAbortedError, getHost } from '../../utils/aiProgress'

const REIMPORT_FAILURE_REASONS: Record<string, string> = {
  SOURCE_NOT_FOUND: 'the page was not found or has been removed',
  SOURCE_BLOCKED: 'the site blocked the request',
  SOURCE_UNREACHABLE: 'the site is unreachable or timed out',
  SOURCE_NO_RECIPE: 'the page no longer contains a recipe'
}

const describeReimportFailure = (targetUrl: string, err: unknown): string => {
  let host = targetUrl
  try { host = new URL(targetUrl).hostname.replace(/^www\./, '') } catch { /* keep raw url */ }
  const code = err instanceof ApiError ? err.code : undefined
  const reason = (code && REIMPORT_FAILURE_REASONS[code]) || 'the import failed'
  return `Couldn't re-import from ${host}: ${reason}. Your recipe is unchanged.`
}

function RecipeFormPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const params = useParams<{ id?: string }>()
  const rawId = params.id?.trim()
  const id = rawId && rawId !== 'undefined' && rawId !== 'null' ? rawId : undefined
  const location = useLocation()
  const { user, household } = useAuth()
  const isEdit = Boolean(id)
  const offline = !(useOptionalOffline()?.isOnline ?? true)

  const [formData, setFormData] = useState<RecipeFormData>({
    name: '',
    description: '',
    ingredients: '',
    instructions: '',
    prepTimeMinutes: undefined,
    cookTimeMinutes: undefined,
    totalTimeMinutes: undefined,
    servings: undefined,
    image: '',
    imageSizes: undefined,
    sourceUrl: undefined,
    tags: [],
    visibility: 'friends',
    language: user?.defaultTranslationLanguage || 'en'
  })

  // Baseline for dirty tracking; reset when a recipe is loaded/copied into the form.
  const baselineRef = useRef<string>('')
  if (baselineRef.current === '') baselineRef.current = JSON.stringify(formData)
  const isDirty = JSON.stringify(formData) !== baselineRef.current
  const confirm = useConfirm()

  // Form values as loaded from the server (edit mode); used by "Show changes"
  const [savedData, setSavedData] = useState<RecipeFormData | null>(null)
  const [showChangesOpen, setShowChangesOpen] = useState(false)

  const setLoadedFormData = (data: RecipeFormData) => {
    baselineRef.current = JSON.stringify(data)
    setSavedData(data)
    setFormData(data)
  }

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoadingRecipe, setIsLoadingRecipe] = useState(false)
  const [availableTags, setAvailableTags] = useState<string[]>([])

  const [nameExists, setNameExists] = useState(false)
  const [isCheckingName, setIsCheckingName] = useState(false)
  const nameCheckDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [privacyMessage, setPrivacyMessage] = useState<string>('')
  const [privacyError, setPrivacyError] = useState<string | null>(null)

  const [importType, setImportType] = useState<'url' | 'text' | 'image'>('url')
  const [importUrl, setImportUrl] = useState('')
  const [importText, setImportText] = useState('')
  const [importImage, setImportImage] = useState<File | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const { toast } = useToast()
  const [aiProgress, setAiProgress] = useState<{ kind: AiProgressKind; host?: string } | null>(null)
  const importRunRef = useRef<{ controller: AbortController; reason?: 'cancelled' | 'timeout' } | null>(null)
  const [isImportingGemini, setIsImportingGemini] = useState(false)
  const [isImportingImage, setIsImportingImage] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importLanguage, setImportLanguage] = useState<string | undefined>(user?.defaultTranslationLanguage)
  const [hasManualImportLanguage, setHasManualImportLanguage] = useState(false)
  const [isImportSettingsOpen, setIsImportSettingsOpen] = useState(false)
  const [isUrlGeminiContextOpen, setIsUrlGeminiContextOpen] = useState(false)
  const [urlGeminiContext, setUrlGeminiContext] = useState('')
  const [includePageText, setIncludePageText] = useState(true)
  const canImportFromUrl = Boolean(importUrl.trim())

  const [uploadImageFile, setUploadImageFile] = useState<File | null>(null)
  const [isUploadingImage, setIsUploadingImage] = useState(false)
  const [previousImageUrl, setPreviousImageUrl] = useState<string>('')
  const [formWasSubmitted, setFormWasSubmitted] = useState(false)
  const allowLeaveRef = useRef(false)
  const hasPrefill = Boolean(location.state?.importUrl || location.state?.importText ||
    new URLSearchParams(location.search).get('url') || location.pathname.includes('share-target'))
  const { pendingDraft, restoreDraft, discardDraft, clearDraft } = useRecipeDraft({
    enabled: !isEdit && !hasPrefill && !formWasSubmitted,
    formData,
    isDirty
  })


  // Warn before reload/close with unsaved changes (App uses BrowserRouter, not a data router,
  // so useBlocker is unavailable; in-app Cancel/back are guarded via useConfirm in handleCancel).
  useEffect(() => {
    if (!isDirty || formWasSubmitted) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (allowLeaveRef.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isDirty, formWasSubmitted])
  const [uploadedImages, setUploadedImages] = useState<string[]>([])
  // Edit-mode re-import: snapshot of the form before the re-import (for Undo) + source host for the notice
  const [reimportState, setReimportState] = useState<{ snapshot: RecipeFormData; host: string } | null>(null)
  const [recipeLoaded, setRecipeLoaded] = useState(false)
  const hasAutoReimported = useRef(false)
  const [originalImageUrl, setOriginalImageUrl] = useState<string>('')

  const importSettingsRef = useRef<HTMLDivElement | null>(null)
  const hasAppliedQueryUrl = useRef(false)

  const {
    isBookmarkTipOpen,
    setIsBookmarkTipOpen,
    bookmarkCopyState,
    setBookmarkCopyState,
    bookmarkTipRef,
    bookmarkButtonRef,
    bookmarkTooltipStyle,
    isSmallScreen
  } = useBookmarkletTip()

  const handleBookmarkletCopy = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(BOOKMARKLET_HREF)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = BOOKMARKLET_HREF
        textarea.style.position = 'fixed'
        textarea.style.top = '-9999px'
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setBookmarkCopyState('copied')
    } catch (copyError) {
      console.error('Failed to copy bookmarklet', copyError)
      setBookmarkCopyState('error')
    }
  }

  // Cancel a pending name-availability check when the page unmounts so its timer
  // cannot call setIsCheckingName after teardown.
  useEffect(() => {
    return () => {
      if (nameCheckDebounce.current) {
        clearTimeout(nameCheckDebounce.current)
      }
    }
  }, [])

  useEffect(() => {
    loadAvailableTags()

    if (isEdit && id) {
      loadRecipe(id)
    } else if (location.state?.importUrl) {
      setImportUrl(location.state.importUrl)
      setImportType('url')
      if (!offline) handleImportUrl(location.state.importUrl) // offline: filled in, imported by hand later
    } else if (location.state?.importText) {
      setImportText(location.state.importText)
      setImportType('text')
      if (!offline) handleImportText(location.state.importText) // offline: filled in, imported by hand later
    }
  }, [isEdit, id, location.state])

  useEffect(() => {
    if (isEdit || hasAppliedQueryUrl.current) return

    const params = new URLSearchParams(location.search)
    const urlParam = params.get('url')?.trim()

    if (!urlParam) return

    hasAppliedQueryUrl.current = true
    setImportType('url')
    setImportUrl(urlParam)
    setFormData(prev => {
      if (prev.sourceUrl?.trim()) {
        return prev
      }
      return {
        ...prev,
        sourceUrl: urlParam
      }
    })

    handleImportUrl(urlParam)
  }, [isEdit, location.search])

  // `?reimport=1`: start the URL re-import once, after the recipe has loaded
  useEffect(() => {
    if (!isEdit || !recipeLoaded || hasAutoReimported.current) return
    if (new URLSearchParams(location.search).get('reimport') !== '1') return
    hasAutoReimported.current = true
    navigate(location.pathname, { replace: true, state: location.state })
    if (formData.sourceUrl?.trim()) {
      void handleImportFromUrl()
    }
  }, [isEdit, recipeLoaded, location.search])

  useEffect(() => {
    if (formData.image !== previousImageUrl) {
      setPreviousImageUrl(formData.image || '')
    }
  }, [formData.image, previousImageUrl])

  useEffect(() => {
    return () => {
      if (!formWasSubmitted) {
        uploadedImages.forEach(imageUrl => {
          if (imageUrl !== formData.image && imageUrl !== originalImageUrl) {
            deleteUploadedImage(imageUrl)
          }
        })
      }
    }
  }, [formWasSubmitted, uploadedImages, formData.image, originalImageUrl])

  useEffect(() => {
    const normalizedDefault = user?.defaultTranslationLanguage || undefined

    if (hasManualImportLanguage) {
      if (importLanguage === normalizedDefault) {
        setHasManualImportLanguage(false)
      }
      return
    }

    setImportLanguage(normalizedDefault)
  }, [user?.defaultTranslationLanguage, hasManualImportLanguage, importLanguage])

  useEffect(() => {
    if (!isImportSettingsOpen) return

    const handleClickOutside = (event: MouseEvent) => {
      if (importSettingsRef.current && !importSettingsRef.current.contains(event.target as Node)) {
        setIsImportSettingsOpen(false)
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsImportSettingsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isImportSettingsOpen])

  useEffect(() => {
    if (importType !== 'url' && isUrlGeminiContextOpen) {
      setIsUrlGeminiContextOpen(false)
      setUrlGeminiContext('')
    }
  }, [importType, isUrlGeminiContextOpen])

  const loadAvailableTags = async () => {
    try {
      const tags = await apiService.getAllTags()
      setAvailableTags(tags)
    } catch (loadError) {
      console.error('Failed to load available tags:', loadError)
    }
  }

  const loadRecipe = async (recipeId: string) => {
    try {
      setIsLoadingRecipe(true)
      const recipe = await apiService.getRecipe(recipeId)

      setLoadedFormData({
        name: recipe.name,
        description: recipe.description,
        ingredients: IngredientHelper.toTextareaFormat(recipe.ingredients),
        instructions: recipe.instructions.join('\n'),
        prepTimeMinutes: recipe.prepTimeMinutes,
        cookTimeMinutes: recipe.cookTimeMinutes,
        totalTimeMinutes: recipe.totalTimeMinutes,
        servings: recipe.servings,
        image: recipe.image || '',
        imageSizes: recipe.imageSizes,
        sourceUrl: recipe.sourceUrl,
        tags: recipe.tags || [],
        visibility: recipe.visibility,
        language: recipe.language || user?.defaultTranslationLanguage || 'en'
      })
      setPreviousImageUrl(recipe.image || '')
      setOriginalImageUrl(recipe.image || '')
      if (recipe.sourceUrl) {
        // Re-import defaults: the recipe's own source and language (not the user's default)
        setImportUrl(recipe.sourceUrl)
        setImportType('url')
        if (recipe.language) {
          setImportLanguage(recipe.language)
          setHasManualImportLanguage(true)
        }
      }
      setRecipeLoaded(true)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load recipe')
      console.error('Failed to load recipe:', loadError)
    } finally {
      setIsLoadingRecipe(false)
    }
  }

  const handleInputChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target

    let processedValue: string | number | undefined = value

    if (name === 'image') {
      const currentUrl = window.location
      const hostname = currentUrl.hostname
      const port = currentUrl.port || (currentUrl.protocol === 'https:' ? '443' : '80')
      const frontendBaseUrl = `${currentUrl.protocol}//${hostname}:${port}`
      const frontendBaseUrlWithoutPort = `${currentUrl.protocol}//${hostname}`

      if (value.startsWith(`${frontendBaseUrl}/uploads/`) || value.startsWith(`${frontendBaseUrlWithoutPort}/uploads/`)) {
        if (value.startsWith(`${frontendBaseUrl}/uploads/`)) {
          processedValue = value.replace(frontendBaseUrl, '')
        } else {
          processedValue = value.replace(frontendBaseUrlWithoutPort, '')
        }
      }
    } else if (
      name === 'prepTimeMinutes' ||
      name === 'cookTimeMinutes' ||
      name === 'totalTimeMinutes' ||
      name === 'servings'
    ) {
      processedValue = value === '' ? undefined : Number(value)
    }

    setFormData(prev => ({
      ...prev,
      [name]: processedValue,
      ...(name === 'image' && !isOurUploadedImage(value) && { imageSizes: undefined })
    }))

    if (name === 'name' && value.trim() && !isEdit) {
      checkNameAvailability(value.trim())
    }
  }

  const handleImportUrl = async (url: string) => {
    setImportUrl(url)
    setImportType('url')
    setIsImporting(true)
    setImportError(null)

    try {
      const response = await runAiImport('url', getHost(url), (signal) =>
        apiService.scrapeRecipeFromUrl(url, undefined, undefined, undefined, signal))
      const recipeData = response.recipeData
      setFormData(prev => ({
        ...prev,
        name: recipeData.name || '',
        description: recipeData.description || '',
        ingredients: recipeData.ingredients ? IngredientHelper.toTextareaFormat(recipeData.ingredients) : '',
        instructions: recipeData.instructions ? recipeData.instructions.join('\n') : '',
        prepTimeMinutes: recipeData.prepTimeMinutes,
        servings: recipeData.servings,
        image: recipeData.image || '',
        sourceUrl: recipeData.sourceUrl || url
      }))
      setImportUrl('')
    } catch (importErr) {
      if (handleAbortedImport(importErr)) return
      console.error('Failed to import recipe from URL:', importErr)
      setImportError(importErr instanceof Error ? importErr.message : 'Failed to import recipe from URL. Please check the URL and try again.')
    } finally {
      setIsImporting(false)
    }
  }

  const handleImportText = async (text: string) => {
    setImportText(text)
    setImportType('text')
    setIsImporting(true)
    setImportError(null)

    try {
      const response = await runAiImport('text', undefined, (signal) =>
        apiService.parseRecipeFromTextGemini(text, undefined, undefined, signal))
      const recipeData = response.recipeData
      setFormData(prev => ({
        ...prev,
        name: recipeData.name || '',
        description: recipeData.description || '',
        ingredients: recipeData.ingredients ? IngredientHelper.toTextareaFormat(recipeData.ingredients) : '',
        instructions: recipeData.instructions ? recipeData.instructions.join('\n') : '',
        prepTimeMinutes: recipeData.prepTimeMinutes,
        servings: recipeData.servings,
        image: recipeData.image || '',
        sourceUrl: recipeData.sourceUrl
      }))
      setImportText('')
    } catch (importErr) {
      if (handleAbortedImport(importErr)) return
      console.error('Failed to parse recipe from text:', importErr)
      setImportError(importErr instanceof Error ? importErr.message : 'Failed to parse recipe from text. Please try again.')
    } finally {
      setIsImporting(false)
    }
  }

  /**
   * Runs an AI import request behind the progress dialog. The dialog is closed again before this
   * resolves/rejects (so a following overwrite confirm never stacks on it). Cancel/timeout abort the
   * request and reject with ImportAbortedError, even if a late response still arrives.
   */
  const runAiImport = async <T,>(kind: AiProgressKind, host: string | undefined, fn: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    const run: { controller: AbortController; reason?: 'cancelled' | 'timeout' } = { controller: new AbortController() }
    importRunRef.current = run
    setAiProgress({ kind, host })
    const timer = setTimeout(() => { run.reason ??= 'timeout'; run.controller.abort() }, IMPORT_TIMEOUT_MS)
    try {
      const result = await fn(run.controller.signal)
      if (run.reason) throw new ImportAbortedError(run.reason)
      return result
    } catch (err) {
      if (run.reason) throw new ImportAbortedError(run.reason)
      throw err
    } finally {
      clearTimeout(timer)
      if (importRunRef.current === run) {
        importRunRef.current = null
        setAiProgress(null)
      }
    }
  }

  const cancelAiImport = () => {
    const run = importRunRef.current
    if (!run) return
    run.reason ??= 'cancelled'
    run.controller.abort()
  }

  /** Returns true when the error was a user cancel / client timeout (already surfaced). */
  const handleAbortedImport = (err: unknown): boolean => {
    if (!(err instanceof ImportAbortedError)) return false
    if (err.reason === 'timeout') setImportError(err.message)
    else toast({ variant: 'info', message: 'Import cancelled' })
    return true
  }

  useEffect(() => () => {
    const run = importRunRef.current
    if (run) { run.reason ??= 'cancelled'; run.controller.abort() }
  }, [])

  const confirmOverwriteIfNeeded = async (): Promise<boolean> => {
    const hasExistingData = formData.name.trim() || formData.description.trim() ||
      formData.ingredients.trim() || formData.instructions.trim()

    if (!hasExistingData) return true

    return confirm({
      title: 'Overwrite current form?',
      description: 'Importing will replace the recipe details you have entered.',
      confirmLabel: 'Overwrite',
      tone: 'danger'
    })
  }

  // A scrape downloads its image locally; delete it when the form keeps the existing one
  const discardUnusedScrapedImage = (scrapedImage?: string) => {
    if (!scrapedImage || scrapedImage === formData.image || !isOurUploadedImage(scrapedImage)) return
    void deleteUploadedImage(scrapedImage)
  }

  const applyReimport = (recipeData: Awaited<ReturnType<typeof apiService.scrapeRecipeFromUrl>>['recipeData'], targetUrl: string) => {
    let host = targetUrl
    try { host = new URL(targetUrl).hostname.replace(/^www\./, '') } catch { /* keep raw url */ }

    const keepImage = Boolean(formData.image)
    if (keepImage) {
      discardUnusedScrapedImage(recipeData.image)
    } else if (recipeData.image && isOurUploadedImage(recipeData.image)) {
      // Track it so it is cleaned up if the form is abandoned or the re-import is undone
      setUploadedImages(prev => [...prev, recipeData.image as string])
    }

    // Keep the first snapshot so repeated re-imports can all be undone in one step
    setReimportState(prev => ({ snapshot: prev?.snapshot ?? formData, host }))

    setFormData(prev => ({
      ...prev,
      name: recipeData.name ?? '',
      description: recipeData.description ?? '',
      ingredients: recipeData.ingredients ? IngredientHelper.toTextareaFormat(recipeData.ingredients) : '',
      instructions: recipeData.instructions ? recipeData.instructions.join('\n') : '',
      prepTimeMinutes: recipeData.prepTimeMinutes,
      cookTimeMinutes: recipeData.cookTimeMinutes,
      totalTimeMinutes: recipeData.totalTimeMinutes,
      servings: recipeData.servings,
      ...(keepImage ? {} : { image: recipeData.image || '', imageSizes: undefined }),
      language: recipeData.language || importLanguage || prev.language,
      originalScrapedData: recipeData.originalScrapedData,
      importAdditionalContext: recipeData.importAdditionalContext ?? '',
      // tags, visibility and sourceUrl are intentionally left unchanged
    }))
    setImportError(null)
  }

  const handleUndoReimport = () => {
    if (!reimportState) return
    const snapshot = reimportState.snapshot
    setFormData(snapshot)
    setReimportState(null)
  }

  const handleImportFromUrl = async () => {
    const targetUrl = importUrl.trim()

    if (!targetUrl) {
      setImportError('Please enter a URL')
      return
    }

    try {
      setIsImporting(true)
      setImportError(null)

      const response = await runAiImport(isEdit ? 'reimport' : 'url', getHost(targetUrl), (signal) =>
        apiService.scrapeRecipeFromUrl(
          targetUrl,
          importLanguage || undefined,
          urlGeminiContext.trim() || undefined,
          includePageText,
          signal
        )
      )
      const recipeData = response.recipeData

      // Re-import (edit mode) skips the overwrite confirm: nothing is saved until Update,
      // and the "Re-imported" banner offers Undo
      if (!isEdit && !(await confirmOverwriteIfNeeded())) return

      if (isEdit) {
        applyReimport(recipeData, targetUrl)
        return
      }

      const normalizedIngredients = recipeData.ingredients
        ? IngredientHelper.toTextareaFormat(recipeData.ingredients)
        : ''
      const normalizedInstructions = recipeData.instructions
        ? recipeData.instructions.join('\n')
        : ''

      setFormData(prev => ({
        ...prev,
        name: recipeData.name ?? '',
        description: recipeData.description ?? '',
        ingredients: normalizedIngredients,
        instructions: normalizedInstructions,
        prepTimeMinutes: recipeData.prepTimeMinutes,
        cookTimeMinutes: recipeData.cookTimeMinutes,
        totalTimeMinutes: recipeData.totalTimeMinutes,
        servings: recipeData.servings,
        image: recipeData.image || '',
        imageSizes: undefined,
        sourceUrl: recipeData.sourceUrl ?? targetUrl,
        tags: prev.tags,
        visibility: prev.visibility,
        originalScrapedData: recipeData.originalScrapedData,
        importAdditionalContext: recipeData.importAdditionalContext,
        language: recipeData.language || prev.language
      }))

      setImportUrl('')
    } catch (importErr) {
      if (handleAbortedImport(importErr)) return
      if (isEdit) {
        // Re-import: nothing was applied (the scrape failed before the overwrite
        // confirm), so the form, images and ?reimport param are already untouched.
        setImportError(describeReimportFailure(targetUrl, importErr))
      } else {
        setImportError(importErr instanceof Error ? importErr.message : 'Failed to import recipe from URL')
      }
      console.error('Failed to import recipe:', importErr)
    } finally {
      setIsImporting(false)
    }
  }

  const handleImportFromTextGemini = async () => {
    if (!importText.trim()) {
      setImportError('Please enter recipe text')
      return
    }

    if (!(await confirmOverwriteIfNeeded())) return

    try {
      setIsImportingGemini(true)
      setImportError(null)

      const response = await runAiImport('text', undefined, (signal) =>
        apiService.parseRecipeFromTextGemini(importText.trim(), importLanguage || undefined, undefined, signal)
      )
      const recipeData = response.recipeData

      setFormData(prev => ({
        ...prev,
        name: recipeData.name,
        description: recipeData.description,
        ingredients: recipeData.ingredients.join('\n'),
        instructions: recipeData.instructions.join('\n'),
        prepTimeMinutes: recipeData.prepTimeMinutes,
        cookTimeMinutes: recipeData.cookTimeMinutes,
        totalTimeMinutes: recipeData.totalTimeMinutes,
        servings: recipeData.servings,
        image: recipeData.image || '',
        imageSizes: undefined,
        sourceUrl: recipeData.sourceUrl,
        tags: prev.tags,
        visibility: prev.visibility,
        originalTextInput: recipeData.originalTextInput,
        importAdditionalContext: recipeData.importAdditionalContext,
        language: recipeData.language || prev.language
      }))

      setImportText('')
    } catch (importErr) {
      if (handleAbortedImport(importErr)) return
      setImportError(importErr instanceof Error ? importErr.message : 'Failed to parse recipe from text')
      console.error('Failed to parse recipe:', importErr)
    } finally {
      setIsImportingGemini(false)
    }
  }

  const handleImportFromImage = async () => {
    if (!importImage) {
      setImportError('Please select an image file')
      return
    }

    if (!(await confirmOverwriteIfNeeded())) return

    try {
      setIsImportingImage(true)
      setImportError(null)

      const response = await runAiImport('image', undefined, (signal) =>
        apiService.parseRecipeFromImage(importImage, importLanguage || undefined, signal)
      )
      const recipeData = response.recipeData

      setFormData(prev => ({
        ...prev,
        name: recipeData.name,
        description: recipeData.description,
        ingredients: recipeData.ingredients.join('\n'),
        instructions: recipeData.instructions.join('\n'),
        prepTimeMinutes: recipeData.prepTimeMinutes,
        cookTimeMinutes: recipeData.cookTimeMinutes,
        totalTimeMinutes: recipeData.totalTimeMinutes,
        servings: recipeData.servings,
        image: recipeData.image || '',
        imageSizes: undefined,
        sourceUrl: recipeData.sourceUrl,
        tags: prev.tags,
        visibility: prev.visibility,
        language: recipeData.language || prev.language
      }))

      setImportImage(null)
      const fileInput = document.getElementById('import-image-file') as HTMLInputElement
      if (fileInput) {
        fileInput.value = ''
      }
    } catch (importErr) {
      if (handleAbortedImport(importErr)) return
      setImportError(importErr instanceof Error ? importErr.message : 'Failed to parse recipe from image')
      console.error('Failed to parse recipe from image:', importErr)
    } finally {
      setIsImportingImage(false)
    }
  }

  const handleImport = () => {
    if (importType === 'url') {
      handleImportFromUrl()
    } else if (importType === 'text') {
      handleImportFromTextGemini()
    } else if (importType === 'image') {
      handleImportFromImage()
    }
  }

  const handleImageFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setUploadImageFile(file)

      try {
        setIsUploadingImage(true)
        const response = await apiService.uploadImage(file)

        setUploadedImages(prev => [...prev, response.imageUrl])

        setFormData(prev => ({
          ...prev,
          image: response.imageUrl,
          imageSizes: response.imageSizes
        }))

        setUploadImageFile(null)
        e.target.value = ''
      } catch (uploadErr) {
        setError(uploadErr instanceof Error ? uploadErr.message : 'Failed to upload image')
        console.error('Failed to upload image:', uploadErr)
      } finally {
        setIsUploadingImage(false)
      }
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (offline) return

    if (!formData.name.trim()) {
      setError('Recipe name is required')
      return
    }

    if (!formData.description.trim()) {
      setError('Description is required')
      return
    }

    if (!formData.ingredients.trim()) {
      setError('Ingredients are required')
      return
    }

    if (!formData.instructions.trim()) {
      setError('Instructions are required')
      return
    }

    if (!formData.language?.trim()) {
      setError('Recipe language is required')
      return
    }

    if (!user) {
      setError('You must be logged in to save recipes')
      return
    }

    if (formData.visibility === 'public' && formData.name.trim()) {
      try {
        const result = await apiService.checkRecipeName(formData.name.trim(), isEdit ? id : undefined)
        if (result.exists) {
          const message = `Cannot save recipe as public: A public recipe with the name "${formData.name.trim()}" already exists.`
          setError(message)
          setPrivacyError(message)
          return
        }
      } catch (nameErr) {
        console.error('Failed to check recipe name:', nameErr)
        setError('Failed to validate recipe name. Please try again.')
        return
      }
    }

    try {
      setLoading(true)

      const recipeData: CreateRecipeData = {
        name: formData.name.trim(),
        description: formData.description.trim(),
        ingredients: IngredientHelper.parseFromTextarea(formData.ingredients),
        instructions: formData.instructions
          .split('\n')
          .map(line => line.trim())
          .filter(line => line.length > 0),
        prepTimeMinutes: formData.prepTimeMinutes,
        cookTimeMinutes: formData.cookTimeMinutes,
        totalTimeMinutes: formData.totalTimeMinutes,
        servings: formData.servings,
        image: formData.image?.trim() || '',
        imageSizes: formData.imageSizes,
        sourceUrl: formData.sourceUrl?.trim() || '',
        tags: formData.tags,
        visibility: formData.visibility,
        householdId: household?.id,
        originalScrapedData: formData.originalScrapedData,
        originalTextInput: formData.originalTextInput,
        importAdditionalContext: formData.importAdditionalContext,
        language: formData.language.trim()
      }

      let savedRecipe: Recipe
      if (isEdit && id) {
        savedRecipe = await apiService.updateRecipe(id, recipeData)
      } else {
        savedRecipe = await apiService.createRecipe(recipeData)
        markFirstRecipeSaved()
      }

      setFormWasSubmitted(true)
      clearDraft()
      void queryClient.invalidateQueries({ queryKey: ['recipes'] })
      void queryClient.invalidateQueries({ queryKey: ['tags'] })

      uploadedImages.forEach(imageUrl => {
        if (imageUrl !== savedRecipe.image && imageUrl !== originalImageUrl) {
          deleteUploadedImage(imageUrl)
        }
      })

      navigate(`/recipe/${savedRecipe.id}`)
    } catch (submitErr) {
      setError(submitErr instanceof Error ? submitErr.message : `Failed to ${isEdit ? 'update' : 'create'} recipe`)
      console.error(`Failed to ${isEdit ? 'update' : 'create'} recipe:`, submitErr)
    } finally {
      setLoading(false)
    }
  }

  const handlePrivacyChange = async (visibility: Visibility) => {
    if (visibility === 'public' && formData.name.trim()) {
      try {
        const result = await apiService.checkRecipeName(formData.name.trim(), isEdit ? id : undefined)
        if (result.exists) {
          setPrivacyError(`Cannot make recipe public: A public recipe with the name "${formData.name.trim()}" already exists.`)
          return
        }
      } catch (privacyErr) {
        console.error('Failed to check recipe name:', privacyErr)
      }
    }

    setFormData(prev => ({ ...prev, visibility }))
    setPrivacyError(null)
  }

  const checkNameAvailability = async (name: string) => {
    if (nameCheckDebounce.current) {
      clearTimeout(nameCheckDebounce.current)
    }

    const timeoutId = setTimeout(async () => {
      try {
        setIsCheckingName(true)
        const result = await apiService.checkRecipeName(name, isEdit ? id : undefined)
        setNameExists(result.exists)

        if (result.exists && formData.visibility === 'public') {
          setFormData(prev => ({ ...prev, visibility: 'friends' }))
          setPrivacyMessage(
            `A public recipe with the name "${name}" already exists. ` +
            'This recipe has been set to Friends instead, to avoid duplicates.'
          )
        } else if (!result.exists && formData.visibility === 'household') {
          setPrivacyMessage(
            `The name "${name}" is unique! Consider making this recipe public to share with the community.`
          )
        } else {
          setPrivacyMessage('')
        }
      } catch (nameErr) {
        console.error('Failed to check recipe name:', nameErr)
        setNameExists(false)
        setPrivacyMessage('')
      } finally {
        setIsCheckingName(false)
      }
    }, 500)

    nameCheckDebounce.current = timeoutId
  }

  const handleCancel = async () => {
    if (isDirty && !formWasSubmitted) {
      const discard = await confirm({
        title: 'Discard changes?',
        description: 'Your unsaved changes will be lost.',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep editing',
        tone: 'danger'
      })
      if (!discard) return
      if (!isEdit) clearDraft()
    }
    // Skip the beforeunload prompt for this intentional in-app navigation
    allowLeaveRef.current = true
    navigate(isEdit && id ? `/recipe/${id}` : '/')
  }

  if (isEdit && isLoadingRecipe) {
    return (
      <div className="px-4 py-8 max-w-3xl mx-auto">
        <div className="text-center py-20">
          <Spinner className="mx-auto mb-4 size-6 text-stone-400" />
          <p className="text-stone-600 dark:text-stone-400">Loading recipe...</p>
        </div>
      </div>
    )
  }

  const isFormValid = Boolean(
    formData.name.trim() &&
    formData.description.trim() &&
    formData.ingredients.trim() &&
    formData.instructions.trim() &&
    formData.language?.trim()
  )

  const hasChanges = isEdit && savedData !== null && getFormChanges(savedData, formData).length > 0
  const openChanges = () => setShowChangesOpen(true)

  const canShowFloatingActions = Boolean(user && isFormValid && !loading)

  return (
    <div className="px-4 pt-6 sm:pt-10 max-w-3xl mx-auto pb-24">
      <LayoutHeader isEdit={isEdit} onBack={handleCancel} />

      {error && (
        <AlertBanner
          variant="error"
          description={error}
          onDismiss={() => setError(null)}
        />
      )}

      {offline && (
        <AlertBanner
          variant="warning"
          description={`You're offline. Saving and importing need a connection.${isEdit ? '' : ' Your draft stays on this device.'}`}
          isCompact
        />
      )}

      {pendingDraft && (
        <AlertBanner
          variant="info"
          description="Restore unsaved draft?"
          isCompact
          actions={
            <div className="flex gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const draft = restoreDraft()
                  if (draft) setFormData(draft)
                }}
              >
                Restore
              </Button>
              <Button variant="ghost" size="sm" onClick={discardDraft}>
                Discard
              </Button>
            </div>
          }
        />
      )}

      {reimportState && (
        <AlertBanner
          variant="success"
          description={`Re-imported from ${reimportState.host} — review the changes and click Update. Nothing is saved until you click Update.`}
          isCompact
          actions={
            <>
              <Button variant="ghost" size="sm" onClick={openChanges}>
                Show changes
              </Button>
              <Button variant="ghost" size="sm" onClick={handleUndoReimport}>
                Undo
              </Button>
            </>
          }
        />
      )}

      {(!isEdit || Boolean(formData.sourceUrl)) && (
        <ImportRecipeCard
          offline={offline}
          mode={isEdit ? 'reimport' : 'create'}
          importType={importType}
          setImportType={setImportType}
          importUrl={importUrl}
          setImportUrl={setImportUrl}
          importText={importText}
          setImportText={setImportText}
          importImage={importImage}
          setImportImage={setImportImage}
          importLanguage={importLanguage}
          setImportLanguage={setImportLanguage}
          hasManualImportLanguage={hasManualImportLanguage}
          setHasManualImportLanguage={setHasManualImportLanguage}
          isImportSettingsOpen={isImportSettingsOpen}
          setIsImportSettingsOpen={setIsImportSettingsOpen}
          importSettingsRef={importSettingsRef}
          isUrlGeminiContextOpen={isUrlGeminiContextOpen}
          setIsUrlGeminiContextOpen={setIsUrlGeminiContextOpen}
          urlGeminiContext={urlGeminiContext}
          setUrlGeminiContext={setUrlGeminiContext}
          includePageText={includePageText}
          setIncludePageText={setIncludePageText}
          canImportFromUrl={canImportFromUrl}
          isImporting={isImporting}
          isImportingGemini={isImportingGemini}
          isImportingImage={isImportingImage}
          handleImport={handleImport}
          handleImportFromTextGemini={handleImportFromTextGemini}
          handleImportFromImage={handleImportFromImage}
          importError={importError}
          setImportError={setImportError}
          isSmallScreen={isSmallScreen}
          isBookmarkTipOpen={isBookmarkTipOpen}
          setIsBookmarkTipOpen={setIsBookmarkTipOpen}
          bookmarkCopyState={bookmarkCopyState}
          handleBookmarkletCopy={handleBookmarkletCopy}
          bookmarkTooltipStyle={bookmarkTooltipStyle}
          bookmarkTipRef={bookmarkTipRef}
          bookmarkButtonRef={bookmarkButtonRef}
        />
      )}

      <form id="recipe-form" onSubmit={handleSubmit} className="space-y-6">
        <BasicInfoSection
          formData={formData}
          onChange={handleInputChange}
          nameExists={nameExists}
          isCheckingName={isCheckingName}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <IngredientsSection formData={formData} onChange={handleInputChange} />
          <InstructionsSection formData={formData} onChange={handleInputChange} />
        </div>

        <AdditionalDetailsSection
          formData={formData}
          onChange={handleInputChange}
          onImageFileSelect={handleImageFileSelect}
          isUploadingImage={isUploadingImage}
          uploadImageFile={uploadImageFile}
        />

        <PrivacyAndTagsSection
          formData={formData}
          onPrivacyChange={handlePrivacyChange}
          privacyError={privacyError}
          setPrivacyError={setPrivacyError}
          privacyMessage={privacyMessage}
          availableTags={availableTags}
          onTagsChange={(tags) => setFormData(prev => ({ ...prev, tags }))}
          loading={loading}
          user={user}
          household={household}
        />

        {!canShowFloatingActions && (
          <ActionButtons
            offline={offline}
            loading={loading}
            isEdit={isEdit}
            onCancel={handleCancel}
            hasChanges={hasChanges}
            onShowChanges={openChanges}
          />
        )}
      </form>

      <BottomActionBar
        offline={offline}
        loading={loading}
        isEdit={isEdit}
        isFormValid={isFormValid}
        onCancel={handleCancel}
        hasChanges={hasChanges}
        onShowChanges={openChanges}
      />

      {aiProgress && (
        <AiProgressDialog kind={aiProgress.kind} host={aiProgress.host} onCancel={cancelAiImport} />
      )}
      {showChangesOpen && (
        <ChangesDialog
          open
          onClose={() => setShowChangesOpen(false)}
          saved={savedData}
          current={formData}
        />
      )}
    </div>
  )
}

export default RecipeFormPage
