import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { apiService, Recipe, CreateRecipeData } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import { IngredientHelper } from '../utils/ingredientHelper'
import { isOurUploadedImage, deleteUploadedImage } from '../utils/imageUtils'
import { SUPPORTED_LANGUAGES, getLanguageName } from '../constants/languages'
import TagInput from '../components/TagInput'
import AlertBanner from '../components/AlertBanner'
import {
  ArrowLeftIcon,
  CheckIcon,
  LockClosedIcon,
  GlobeAltIcon,
  HomeIcon,
  Cog6ToothIcon,
  XMarkIcon,
  PlusIcon,
  MinusIcon
} from '@heroicons/react/24/outline'

const BOOKMARKLET_HREF = "javascript:(function(){const target='https://recipereaper.app/add-recipe?url='+encodeURIComponent(window.location.href);window.open(target,'_blank');})();"

interface RecipeFormData {
  name: string
  description: string
  ingredients: string
  instructions: string
  prepTimeMinutes?: number
  cookTimeMinutes?: number
  totalTimeMinutes?: number
  servings?: number
  image?: string
  imageSizes?: {
    small: { url: string; width: number; height?: number }
    medium: { url: string; width: number; height?: number }
    large: { url: string; width: number; height?: number }
  }
  sourceUrl?: string
  tags: string[]
  isPublic?: boolean
  // Original input tracking
  originalScrapedData?: string
  originalTextInput?: string
  importAdditionalContext?: string
  language: string
}


function RecipeFormPage() {
  const navigate = useNavigate()
  const params = useParams<{ id?: string }>()
  const rawId = params.id?.trim()
  const id = rawId && rawId !== 'undefined' && rawId !== 'null' ? rawId : undefined
  const location = useLocation()
  const { user, household } = useAuth()
  const isEdit = Boolean(id)
  const copiedRecipe = location.state?.copiedRecipe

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
    isPublic: true, // Default to public
    language: user?.defaultTranslationLanguage || 'en'
  })

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoadingRecipe, setIsLoadingRecipe] = useState(false)
  const [availableTags, setAvailableTags] = useState<string[]>([])

  // Privacy state
  const [nameExists, setNameExists] = useState(false)
  const [isCheckingName, setIsCheckingName] = useState(false)
  const [nameCheckDebounce, setNameCheckDebounce] = useState<NodeJS.Timeout | null>(null)
  const [privacyMessage, setPrivacyMessage] = useState<string>('')
  const [privacyError, setPrivacyError] = useState<string | null>(null)

  // Import state
  const [importType, setImportType] = useState<'url' | 'text' | 'image'>('url')
  const [importUrl, setImportUrl] = useState('')
  const [importText, setImportText] = useState('')
  const [importImage, setImportImage] = useState<File | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [isImportingGemini, setIsImportingGemini] = useState(false)
  const [isImportingImage, setIsImportingImage] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importLanguage, setImportLanguage] = useState<string | undefined>(user?.defaultTranslationLanguage)
  const [hasManualImportLanguage, setHasManualImportLanguage] = useState(false)
  const [isImportSettingsOpen, setIsImportSettingsOpen] = useState(false)
  const [isUrlGeminiContextOpen, setIsUrlGeminiContextOpen] = useState(false)
  const [urlGeminiContext, setUrlGeminiContext] = useState('')
  const canImportFromUrl = Boolean(importUrl.trim())
  const [isBookmarkTipOpen, setIsBookmarkTipOpen] = useState(false)
  const [bookmarkCopyState, setBookmarkCopyState] = useState<'idle' | 'copied' | 'error'>('idle')
  const [bookmarkTipPosition, setBookmarkTipPosition] = useState<{ top: number; left: number } | null>(null)
  const [isSmallScreen, setIsSmallScreen] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(max-width: 639px)').matches
  })

  // Image upload state (for upload button next to Image URL)
  const [uploadImageFile, setUploadImageFile] = useState<File | null>(null)
  const [isUploadingImage, setIsUploadingImage] = useState(false)
  const [previousImageUrl, setPreviousImageUrl] = useState<string>('')
  const [formWasSubmitted, setFormWasSubmitted] = useState(false)
  const [uploadedImages, setUploadedImages] = useState<string[]>([])
  const [originalImageUrl, setOriginalImageUrl] = useState<string>('')
  const importSettingsRef = useRef<HTMLDivElement | null>(null)
  const hasAppliedQueryUrl = useRef(false)
  const bookmarkTipRef = useRef<HTMLDivElement | null>(null)
  const bookmarkButtonRef = useRef<HTMLButtonElement | null>(null)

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
    } catch (error) {
      console.error('Failed to copy bookmarklet', error)
      setBookmarkCopyState('error')
    }
  }

  useEffect(() => {
    // Load available tags
    loadAvailableTags()

    if (isEdit && id) {
      loadRecipe(id)
    } else if (copiedRecipe) {
      // Pre-populate form with copied recipe data
      setFormData({
        name: copiedRecipe.name,
        description: copiedRecipe.description,
        ingredients: IngredientHelper.toTextareaFormat(copiedRecipe.ingredients),
        instructions: copiedRecipe.instructions.join('\n'),
        prepTimeMinutes: copiedRecipe.prepTimeMinutes,
        cookTimeMinutes: copiedRecipe.cookTimeMinutes,
        totalTimeMinutes: copiedRecipe.totalTimeMinutes,
        servings: copiedRecipe.servings,
        image: copiedRecipe.image || '',
        imageSizes: copiedRecipe.imageSizes,
        sourceUrl: copiedRecipe.sourceUrl,
        tags: copiedRecipe.tags || [],
        isPublic: false, // Copied recipes default to private
        language: copiedRecipe.language || user?.defaultTranslationLanguage || 'en'
      })
      setPreviousImageUrl(copiedRecipe.image || '')
      setOriginalImageUrl(copiedRecipe.image || '')
    } else if (location.state?.importUrl) {
      // Handle shared URL from share target
      setImportUrl(location.state.importUrl)
      setImportType('url')
      // Auto-import the shared URL
      handleImportUrl(location.state.importUrl)
    } else if (location.state?.importText) {
      // Handle shared text from share target
      setImportText(location.state.importText)
      setImportType('text')
      // Auto-import the shared text
      handleImportText(location.state.importText)
    }
  }, [isEdit, id, copiedRecipe, location.state])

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

    // Automatically import the recipe so the form is populated
    handleImportUrl(urlParam)
  }, [isEdit, location.search])

  // Track image URL changes - don't delete images during editing
  useEffect(() => {
    if (formData.image !== previousImageUrl) {
      // Only update the previous URL tracker - no automatic deletion
      setPreviousImageUrl(formData.image || '')
    }
  }, [formData.image, previousImageUrl])

  // Conservative cleanup - only delete unused uploaded images when leaving form without saving
  useEffect(() => {
    return () => {
      // Only cleanup uploaded images that are not being used and form wasn't submitted
      if (!formWasSubmitted) {
        uploadedImages.forEach(imageUrl => {
          // Don't delete the current image or the original image
          if (imageUrl !== formData.image && imageUrl !== originalImageUrl) {
            deleteUploadedImage(imageUrl)
          }
        })
      }
    }
  }, [formWasSubmitted, uploadedImages, formData.image, originalImageUrl])

  useEffect(() => {
    if (!isBookmarkTipOpen) return

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (bookmarkTipRef.current && !bookmarkTipRef.current.contains(event.target as Node)) {
        setIsBookmarkTipOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [isBookmarkTipOpen])

  useEffect(() => {
    if (!isBookmarkTipOpen) {
      setBookmarkCopyState('idle')
    }
  }, [isBookmarkTipOpen])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const mediaQuery = window.matchMedia('(max-width: 639px)')

    const handleChange = (event: MediaQueryListEvent | MediaQueryList) => {
      setIsSmallScreen(event.matches)
    }

    handleChange(mediaQuery)

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange)
      return () => mediaQuery.removeEventListener('change', handleChange)
    }

    mediaQuery.addListener(handleChange)
    return () => mediaQuery.removeListener(handleChange)
  }, [])

  useEffect(() => {
    if (!isBookmarkTipOpen || !isSmallScreen) return

    const updatePosition = () => {
      if (!bookmarkButtonRef.current) return
      const rect = bookmarkButtonRef.current.getBoundingClientRect()
      setBookmarkTipPosition({
        top: rect.bottom + 12,
        left: rect.left + rect.width / 2
      })
    }

    updatePosition()

    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)

    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [isBookmarkTipOpen, isSmallScreen])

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
    } catch (err) {
      console.error('Failed to load available tags:', err)
    }
  }


  const loadRecipe = async (recipeId: string) => {
    try {
      setIsLoadingRecipe(true)
      const recipe = await apiService.getRecipe(recipeId)

      setFormData({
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
        isPublic: recipe.isPublic,
        language: recipe.language || user?.defaultTranslationLanguage || 'en'
      })
      setPreviousImageUrl(recipe.image || '')
      setOriginalImageUrl(recipe.image || '')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recipe')
      console.error('Failed to load recipe:', err)
    } finally {
      setIsLoadingRecipe(false)
    }
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target

    let processedValue: string | number | undefined = value

    // Special handling for image field
    if (name === 'image') {
      // If the user enters a full URL that matches our current domain, convert to relative
      const currentUrl = window.location
      const hostname = currentUrl.hostname
      const port = currentUrl.port || (currentUrl.protocol === 'https:' ? '443' : '80')
      const frontendBaseUrl = `${currentUrl.protocol}//${hostname}:${port}`
      const frontendBaseUrlWithoutPort = `${currentUrl.protocol}//${hostname}`

      // Try both with and without port for better compatibility
      if (value.startsWith(`${frontendBaseUrl}/uploads/`) || value.startsWith(`${frontendBaseUrlWithoutPort}/uploads/`)) {
        // Convert full URL back to relative path
        if (value.startsWith(`${frontendBaseUrl}/uploads/`)) {
          processedValue = value.replace(frontendBaseUrl, '')
        } else {
          processedValue = value.replace(frontendBaseUrlWithoutPort, '')
        }
      }
      // External URLs are kept as-is
    } else if (
      name === 'prepTimeMinutes' ||
      name === 'cookTimeMinutes' ||
      name === 'totalTimeMinutes' ||
      name === 'servings'
    ) {
      processedValue = value === '' ? undefined : Number(value)
    } else {
      processedValue = value
    }

    setFormData(prev => ({
      ...prev,
      [name]: processedValue,
      // Clear imageSizes if user manually changes image URL (unless it's our upload)
      ...(name === 'image' && !isOurUploadedImage(value) && { imageSizes: undefined })
    }))

    // Check name availability for smart privacy defaulting
    if (name === 'name' && value.trim() && !isEdit) {
      checkNameAvailability(value.trim())
    }
  }

  // Wrapper functions for auto-importing shared content
  const handleImportUrl = async (url: string) => {
    setImportUrl(url)
    setImportType('url')
    setIsImporting(true)
    setImportError(null)

    try {
      const response = await apiService.scrapeRecipeFromUrl(url)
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
    } catch (error) {
      console.error('Failed to import recipe from URL:', error)
      setImportError(error instanceof Error ? error.message : 'Failed to import recipe from URL. Please check the URL and try again.')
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
      const response = await apiService.parseRecipeFromTextGemini(text)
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
    } catch (error) {
      console.error('Failed to parse recipe from text:', error)
      setImportError(error instanceof Error ? error.message : 'Failed to parse recipe from text. Please try again.')
    } finally {
      setIsImporting(false)
    }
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

      const response = await apiService.scrapeRecipeFromUrl(
        targetUrl,
        importLanguage || undefined,
        urlGeminiContext.trim() || undefined
      )
      const recipeData = response.recipeData

      const normalizedIngredients = recipeData.ingredients
        ? IngredientHelper.toTextareaFormat(recipeData.ingredients)
        : ''
      const normalizedInstructions = recipeData.instructions
        ? recipeData.instructions.join('\n')
        : ''

      // Check if form has existing data and confirm overwrite
      const hasExistingData = formData.name.trim() || formData.description.trim() ||
        formData.ingredients.trim() || formData.instructions.trim()

      if (hasExistingData) {
        const shouldOverwrite = window.confirm(
          'This will overwrite your current form data. Do you want to continue?'
        )
        if (!shouldOverwrite) return
      }

      // Update form with imported data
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
    isPublic: prev.isPublic,
    // Store original input data
    originalScrapedData: recipeData.originalScrapedData,
    importAdditionalContext: recipeData.importAdditionalContext,
    language: recipeData.language || prev.language
  }))

      // Clear import URL
      setImportUrl('')
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import recipe from URL')
      console.error('Failed to import recipe:', err)
    } finally {
      setIsImporting(false)
    }
  }

  const handleImportFromText = async () => {
    if (!importText.trim()) {
      setImportError('Please enter recipe text')
      return
    }

    try {
      setIsImporting(true)
      setImportError(null)

      const response = await apiService.parseRecipeFromTextGemini(importText.trim(), importLanguage || undefined)
      const recipeData = response.recipeData

      // Check if form has existing data and confirm overwrite
      const hasExistingData = formData.name.trim() || formData.description.trim() ||
        formData.ingredients.trim() || formData.instructions.trim()

      if (hasExistingData) {
        const shouldOverwrite = window.confirm(
          'This will overwrite your current form data. Do you want to continue?'
        )
        if (!shouldOverwrite) return
      }

      // Update form with imported data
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
        tags: [],
        isPublic: true,
        // Store original input data
        originalTextInput: recipeData.originalTextInput,
        language: recipeData.language || prev.language
      }))

      // Clear import text
      setImportText('')
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse recipe from text')
      console.error('Failed to parse recipe:', err)
    } finally {
      setIsImporting(false)
    }
  }

  const handleImportFromTextGemini = async () => {
    if (!importText.trim()) {
      setImportError('Please enter recipe text')
      return
    }

    try {
      setIsImportingGemini(true)
      setImportError(null)

      const response = await apiService.parseRecipeFromTextGemini(
        importText.trim(),
        importLanguage || undefined
      )
      const recipeData = response.recipeData

      // Check if form has existing data and confirm overwrite
      const hasExistingData = formData.name.trim() || formData.description.trim() ||
        formData.ingredients.trim() || formData.instructions.trim()

      if (hasExistingData) {
        const shouldOverwrite = window.confirm(
          'This will overwrite your current form data. Do you want to continue?'
        )
        if (!shouldOverwrite) return
      }

      // Update form with imported data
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
        tags: [],
        isPublic: true,
        // Store original input data
        originalTextInput: recipeData.originalTextInput,
        importAdditionalContext: recipeData.importAdditionalContext,
        language: recipeData.language || prev.language
      }))

      // Clear import text
      setImportText('')
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse recipe from text')
      console.error('Failed to parse recipe:', err)
    } finally {
      setIsImportingGemini(false)
    }
  }

  const handleImport = () => {
    if (importType === 'url') {
      handleImportFromUrl()
    } else if (importType === 'text') {
      handleImportFromText()
    } else if (importType === 'image') {
      handleImportFromImage()
    }
  }

  const handleImportFromImage = async () => {
    if (!importImage) {
      setImportError('Please select an image file')
      return
    }

    try {
      setIsImportingImage(true)
      setImportError(null)

      const response = await apiService.parseRecipeFromImage(importImage, importLanguage || undefined)
      const recipeData = response.recipeData

      // Check if form has existing data and confirm overwrite
      const hasExistingData = formData.name.trim() || formData.description.trim() ||
        formData.ingredients.trim() || formData.instructions.trim()

      if (hasExistingData) {
        const shouldOverwrite = window.confirm(
          'This will overwrite your current form data. Do you want to continue?'
        )
        if (!shouldOverwrite) return
      }

      // Update form with imported data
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
        tags: [],
        isPublic: true,
        language: recipeData.language || prev.language
      }))

      // Clear import image
      setImportImage(null)
      // Reset the file input if it exists
      const fileInput = document.getElementById('import-image-file') as HTMLInputElement
      if (fileInput) {
        fileInput.value = ''
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse recipe from image')
      console.error('Failed to parse recipe from image:', err)
    } finally {
      setIsImportingImage(false)
    }
  }

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setUploadImageFile(file)

      // Upload immediately after file selection
      try {
        setIsUploadingImage(true)
        const response = await apiService.uploadImage(file)

        // Track uploaded images for potential cleanup, but don't delete immediately
        // Add to our list of uploaded images for this session
        setUploadedImages(prev => [...prev, response.imageUrl])

        // Set the image URL and sizes in the form data
        setFormData(prev => ({
          ...prev,
          image: response.imageUrl,
          imageSizes: response.imageSizes
        }))

        // Clear the selected file
        setUploadImageFile(null)
        // Reset the file input
        e.target.value = ''
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload image')
        console.error('Failed to upload image:', err)
        // Keep the file selected if upload failed
      } finally {
        setIsUploadingImage(false)
      }
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    // Validation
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

    // Validate name conflicts for public recipes
    if (formData.isPublic && formData.name.trim()) {
      try {
        const result = await apiService.checkRecipeName(formData.name.trim(), isEdit ? id : undefined)
        if (result.exists) {
          setError(`Cannot save recipe as public: A public recipe with the name "${formData.name.trim()}" already exists.`)
          setPrivacyError(`Cannot save recipe as public: A public recipe with the name "${formData.name.trim()}" already exists.`)
          return
        }
      } catch (err) {
        console.error('Failed to check recipe name:', err)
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
        isPublic: formData.isPublic,
        householdId: household?.id,
        // Pass original input data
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
      }

      // Mark that form was successfully submitted (prevents image cleanup)
      setFormWasSubmitted(true)

      // Clean up unused uploaded images after successful save
      uploadedImages.forEach(imageUrl => {
        // Delete uploaded images that aren't being used in the saved recipe
        if (imageUrl !== savedRecipe.image && imageUrl !== originalImageUrl) {
          deleteUploadedImage(imageUrl)
        }
      })

      // Navigate to the recipe detail page
      navigate(`/recipe/${savedRecipe.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${isEdit ? 'update' : 'create'} recipe`)
      console.error(`Failed to ${isEdit ? 'update' : 'create'} recipe:`, err)
    } finally {
      setLoading(false)
    }
  }

  const handlePrivacyChange = async (isPublic: boolean) => {
    if (isPublic && formData.name.trim()) {
      // Check if trying to make public and name already exists
      try {
        const result = await apiService.checkRecipeName(formData.name.trim(), isEdit ? id : undefined)
        if (result.exists) {
          setPrivacyError(`Cannot make recipe public: A public recipe with the name "${formData.name.trim()}" already exists.`)
          return // Don't change the privacy setting
        }
      } catch (err) {
        console.error('Failed to check recipe name:', err)
      }
    }

    setFormData(prev => ({ ...prev, isPublic }))
    setPrivacyError(null) // Clear any previous errors
  }

  const checkNameAvailability = async (name: string) => {
    if (nameCheckDebounce) {
      clearTimeout(nameCheckDebounce)
    }

    const timeoutId = setTimeout(async () => {
      try {
        setIsCheckingName(true)
        const result = await apiService.checkRecipeName(name, isEdit ? id : undefined)
        setNameExists(result.exists)

        if (result.exists && formData.isPublic) {
          setFormData(prev => ({ ...prev, isPublic: false }))
          setPrivacyMessage(
            `A public recipe with the name "${name}" already exists. ` +
            'This recipe has been automatically set to private to avoid duplicates.'
          )
        } else if (!result.exists && !formData.isPublic && !copiedRecipe) {
          // If name is unique and user hasn't manually set to private, suggest public
          setPrivacyMessage(
            `The name "${name}" is unique! Consider making this recipe public to share with the community.`
          )
        } else {
          setPrivacyMessage('')
        }
      } catch (err) {
        console.error('Failed to check recipe name:', err)
        setNameExists(false)
        setPrivacyMessage('')
      } finally {
        setIsCheckingName(false)
      }
    }, 500) // 500ms debounce

    setNameCheckDebounce(timeoutId)
  }

  const handleCancel = () => {
    navigate(isEdit && id ? `/recipe/${id}` : '/')
  }

  if (isEdit && isLoadingRecipe) {
    return (
      <div className="px-4 py-8 max-w-3xl mx-auto">
        <div className="text-center py-20">
          <div className="w-8 h-8 border-4 border-gray-300 border-t-blue-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">Loading recipe...</p>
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

  const canShowFloatingActions = Boolean(user && isFormValid && !loading)
  const bookmarkTooltipStyle = isSmallScreen && bookmarkTipPosition
    ? {
        top: bookmarkTipPosition.top
      }
    : undefined

  return (
    <div className="px-4 py-6 max-w-3xl mx-auto pb-20">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={handleCancel}
          className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          aria-label="Go back"
        >
          <ArrowLeftIcon className="w-5 h-5 text-gray-600 dark:text-gray-300" />
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            {isEdit ? 'Edit Recipe' : 'Add New Recipe'}
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {isEdit ? 'Update your recipe details' : 'Create and share your culinary masterpiece'}
          </p>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <AlertBanner
          variant="error"
          description={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* Import Section */}
      {!isEdit && !copiedRecipe && (
        <div className="relative bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800 p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-blue-900 dark:text-blue-100">
                Import Recipe
              </h2>
              <p className="text-sm text-blue-700 dark:text-blue-300">
                Quickly fill in the form by importing recipes from different sources.
              </p>
            </div>
            <div className="relative" ref={importSettingsRef}>
              <button
                type="button"
                onClick={() => setIsImportSettingsOpen(prev => !prev)}
                aria-label="Import settings"
                aria-haspopup="dialog"
                aria-expanded={isImportSettingsOpen}
                className={`p-2 rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-blue-400 dark:focus:ring-blue-300 ${
                  isImportSettingsOpen
                    ? 'bg-white dark:bg-blue-900 text-blue-900 dark:text-blue-100 border border-blue-200 dark:border-blue-700 shadow-sm'
                    : 'text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-800/40'
                }`}
              >
                <Cog6ToothIcon className="w-5 h-5" />
              </button>

              {isImportSettingsOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-lg border border-blue-200 dark:border-blue-700 bg-white dark:bg-blue-900/95 shadow-xl z-20 p-4">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="text-sm font-semibold text-blue-900 dark:text-blue-100">
                        Import Settings
                      </p>
                      <p className="text-xs text-blue-600 dark:text-blue-300">
                        Note: You can change the defaults in your user profile.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsImportSettingsOpen(false)}
                      aria-label="Close import settings"
                      className="text-blue-500 hover:text-blue-700 dark:text-blue-200 dark:hover:text-blue-100"
                    >
                      <XMarkIcon className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-blue-700 dark:text-blue-300">
                      Translation Language
                    </label>
                    <select
                      value={importLanguage || ''}
                      onChange={(e) => {
                        setHasManualImportLanguage(true)
                        setImportLanguage(e.target.value || undefined)
                      }}
                      className="w-full rounded-md border border-blue-200/60 bg-blue-50/40 px-3 py-2 text-sm text-blue-900 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 appearance-none dark:border-blue-500/30 dark:bg-blue-900/60 dark:text-blue-100 dark:focus:border-blue-300"
                    >
                      <option value="">Original Language (No Translation)</option>
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name} ({lang.nativeName})
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-blue-600 dark:text-blue-400">
                      {importLanguage
                        ? `Recipe will be translated to ${getLanguageName(importLanguage)}`
                        : 'Recipe will be kept in its original language'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Import Type Tabs */}
          <div className="flex mb-4 bg-blue-100 dark:bg-blue-800/30 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setImportType('url')}
              className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                importType === 'url'
                  ? 'bg-white dark:bg-blue-900 text-blue-900 dark:text-blue-100 shadow-sm'
                  : 'text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-100'
              }`}
            >
              URL
            </button>
            <button
              type="button"
              onClick={() => setImportType('text')}
              className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                importType === 'text'
                  ? 'bg-white dark:bg-blue-900 text-blue-900 dark:text-blue-100 shadow-sm'
                  : 'text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-100'
              }`}
            >
              Text
            </button>
            <button
              type="button"
              onClick={() => setImportType('image')}
              className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                importType === 'image'
                  ? 'bg-white dark:bg-blue-900 text-blue-900 dark:text-blue-100 shadow-sm'
                  : 'text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-100'
              }`}
            >
              Image
            </button>
          </div>

          {/* Import Content */}
          {importType === 'url' ? (
            <>
              <p className="text-sm text-blue-700 dark:text-blue-300 mb-4">
                Paste a recipe URL to automatically fill in the form with recipe data from supported websites.
                <span className="inline-block ml-2 relative align-middle" ref={bookmarkTipRef}>
                  <button
                    type="button"
                    ref={bookmarkButtonRef}
                    onClick={() => setIsBookmarkTipOpen(prev => !prev)}
                    aria-expanded={isBookmarkTipOpen}
                    aria-haspopup="dialog"
                    className="p-1 rounded-full text-blue-800 dark:text-blue-100 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    title="How to use the bookmarklet"
                  >
                    <span className="sr-only">How to bookmark import shortcut</span>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12A9 9 0 113 12a9 9 0 0118 0z" />
                    </svg>
                  </button>
                  {isBookmarkTipOpen && (
                    <div
                      role="dialog"
                      aria-label="Bookmark instructions"
                      className={`${isSmallScreen
                        ? 'fixed left-1/2 -translate-x-1/2 px-4 w-[calc(100vw-2rem)] max-w-sm'
                        : 'absolute right-0 mt-2 w-72'} z-20 max-w-[90vw] rounded-lg border border-blue-200 bg-white p-3 text-sm shadow-lg dark:border-blue-700 dark:bg-blue-950`}
                      style={bookmarkTooltipStyle}
                    >
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-900 dark:text-blue-100 mb-1">Quick tip</p>
                      <p className="text-xs text-blue-800 dark:text-blue-100 mb-2">
                        Add a bookmarklet so this page opens pre-filled with the recipe you're viewing.
                      </p>
                      <label className="text-[0.65rem] font-semibold text-blue-900 dark:text-blue-100 mb-1 block" htmlFor="bookmarklet-snippet">
                        Bookmarklet code
                      </label>
                      <textarea
                        id="bookmarklet-snippet"
                        readOnly
                        value={BOOKMARKLET_HREF}
                        className="w-full rounded-md border border-blue-100 bg-blue-50/60 p-2 text-[0.65rem] font-mono text-blue-900 dark:border-blue-700 dark:bg-blue-900/40 dark:text-blue-100 break-all"
                        rows={3}
                        onFocus={(e) => e.target.select()}
                      />
                      <button
                        type="button"
                        onClick={handleBookmarkletCopy}
                        className="mt-2 w-full rounded-md bg-blue-600 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-70"
                      >
                        {bookmarkCopyState === 'copied' ? 'Copied!' : 'Copy bookmarklet' }
                      </button>
                      {bookmarkCopyState === 'error' && (
                        <p className="mt-1 text-[0.65rem] text-red-600 dark:text-red-400">
                          Copy failed. Manually select the code above and copy it.
                        </p>
                      )}
                      <div className="mt-3 border-t border-blue-100 pt-3 dark:border-blue-700">
                        <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-blue-900 dark:text-blue-100 mb-1">
                          Mobile steps
                        </p>
                        <ol className="list-decimal list-inside space-y-1 text-[0.7rem] text-blue-900 dark:text-blue-100">
                          <li>Tap “Copy bookmarklet” above.</li>
                          <li>Open your browser menu and choose “Add Bookmark” (or “Add to Home Screen”).</li>
                          <li>Edit the saved bookmark, paste the copied code into the URL field, and save.</li>
                          <li>Use that bookmark whenever you want to send the current recipe here.</li>
                        </ol>
                      </div>
                      <div className="mt-3 border-t border-blue-100 pt-3 dark:border-blue-700">
                        <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-blue-900 dark:text-blue-100 mb-1">
                          Desktop quick add
                        </p>
                        <p className="text-[0.7rem] text-blue-900 dark:text-blue-100">
                          Drag the{' '}
                          <a
                            href={BOOKMARKLET_HREF}
                            className="underline decoration-dashed underline-offset-2"
                          >
                            Reap Recipe bookmarklet
                          </a>{' '}
                          to your bookmarks bar. When you are on a recipe, click it to jump here with the URL pre-filled.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsBookmarkTipOpen(false)}
                        className="mt-3 w-full rounded-md border border-blue-200/60 px-2 py-1 text-xs font-semibold text-blue-900 hover:bg-blue-50 dark:border-blue-600 dark:text-blue-100 dark:hover:bg-blue-800"
                      >
                        Close
                      </button>
                    </div>
                  )}
                </span>
              </p>
              <div className="flex flex-col gap-3">
                <div className="flex gap-3">
                  <input
                    type="text"
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://example.com/recipe"
                    className="flex-1 px-3 py-2 border border-blue-300 dark:border-blue-600 rounded-lg bg-white dark:bg-blue-900/30 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-blue-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                    disabled={isImporting}
                    pattern="https?://.*"
                    title="Please enter a valid URL starting with http:// or https://"
                    inputMode="url"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setIsUrlGeminiContextOpen(prev => {
                        const next = !prev
                        if (!next) {
                          setUrlGeminiContext('')
                        }
                        return next
                      })
                    }}
                    className={`inline-flex items-center justify-center px-3 py-2 rounded-md border transition-colors focus:outline-none focus:ring-2 focus:ring-green-500/60 dark:focus:ring-green-400/60 ${
                      isUrlGeminiContextOpen
                        ? 'border-green-500 bg-green-50 text-green-700 dark:border-green-400 dark:bg-green-900/40 dark:text-green-100'
                        : 'border-green-200 text-green-700 hover:bg-green-50 dark:border-green-600 dark:text-green-200 dark:hover:bg-green-900/30'
                    } ${isImporting ? 'opacity-80 cursor-not-allowed' : ''}`}
                    aria-expanded={isUrlGeminiContextOpen}
                    aria-controls="url-gemini-extra-context"
                    aria-label={isUrlGeminiContextOpen ? 'Hide extra Gemini note' : 'Add note for Gemini'}
                    disabled={isImporting}
                  >
                    {isUrlGeminiContextOpen ? (
                      <MinusIcon className="w-4 h-4" />
                    ) : (
                      <PlusIcon className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {isUrlGeminiContextOpen && (
                  <div
                    className="w-full rounded-lg border border-green-200 bg-green-50/50 p-3 dark:border-green-700 dark:bg-green-900/30"
                    id="url-gemini-extra-context"
                  >
                    <label
                      htmlFor="url-gemini-context"
                      className="block text-xs font-medium text-green-800 dark:text-green-100 mb-2"
                    >
                      Extra description or instructions (optional)
                    </label>
                    <textarea
                      id="url-gemini-context"
                      value={urlGeminiContext}
                      onChange={(e) => setUrlGeminiContext(e.target.value)}
                      rows={3}
                      className="w-full rounded-md border border-green-200 bg-white/90 px-3 py-2 text-sm text-green-900 placeholder-green-700/60 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-400 dark:border-green-600 dark:bg-green-950/40 dark:text-green-100 dark:placeholder-green-300"
                      placeholder="The URL scraper doesn't always capture the full recipe description. Add the complete description here along with any special instructions, tips, or notes for a more comprehensive import."
                      disabled={isImporting}
                    />
                  
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (isImporting) return
                    handleImport()
                  }}
                  aria-disabled={!canImportFromUrl}
                  disabled={isImporting}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-white text-sm font-medium rounded-lg transition-colors duration-200 w-full sm:w-auto ${
                    canImportFromUrl ? 'bg-blue-600 hover:bg-blue-700' : 'bg-blue-400 cursor-not-allowed'
                  } ${isImporting ? 'opacity-80 cursor-not-allowed' : ''}`}
                >
                  {isImporting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Importing...
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
                      </svg>
                      Import
                    </>
                  )}
                </button>
              </div>
            </>
          ) : importType === 'text' ? (
            <>
              <p className="text-sm text-blue-700 dark:text-blue-300 mb-4">
                Paste recipe text from cookbooks, websites, or handwritten notes to automatically parse and fill in the form. Or describe your ingredients and cooking ideas to let AI generate a complete recipe with instructions and variations.
              </p>
              <div className="space-y-3">
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={`Paste your recipe text here, for example:

Chocolate Chip Cookies

This recipe makes the perfect chewy chocolate chip cookies.

Ingredients:
- 2 cups all-purpose flour
- 1 tsp baking soda
- 1 tsp salt
- 1 cup butter, softened
- 3/4 cup brown sugar
- 1/2 cup white sugar
- 2 large eggs
- 2 tsp vanilla extract
- 2 cups chocolate chips

Instructions:
1. Preheat oven to 375°F
2. Mix flour, baking soda, and salt in a bowl
3. Cream butter and sugars together
4. Add eggs and vanilla to butter mixture
5. Gradually mix in flour mixture
6. Stir in chocolate chips
7. Bake for 9-11 minutes

Prep time: 15 minutes
Cook time: 10 minutes
Serves: 24 cookies`}
                  rows={8}
                  className="w-full px-3 py-2 border border-blue-300 dark:border-blue-600 rounded-lg bg-white dark:bg-blue-900/30 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-blue-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors resize-none text-sm"
                  disabled={isImporting || isImportingGemini}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleImportFromTextGemini}
                    disabled={isImporting || isImportingGemini || !importText.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-green-400 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors duration-200"
                  >
                    {isImportingGemini ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        Parsing...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                        Parse
                      </>
                    )}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-blue-700 dark:text-blue-300 mb-4">
                Upload a photo of a recipe from a book, handwritten notes, or screenshot. The AI will extract the text and convert it to a structured recipe.
              </p>
              <div className="space-y-3">
                <div className="flex flex-col items-center justify-center w-full">
                  <label
                    htmlFor="import-image-file"
                    className="flex flex-col items-center justify-center w-full h-64 border-2 border-blue-300 border-dashed rounded-lg cursor-pointer bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors"
                  >
                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                      <svg className="w-10 h-10 mb-3 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                      <p className="mb-2 text-sm text-blue-700 dark:text-blue-300">
                        <span className="font-semibold">Click to upload</span> or drag and drop
                      </p>
                      <p className="text-xs text-blue-600 dark:text-blue-400">
                        PNG, JPG, JPEG (Max 10MB)
                      </p>
                    </div>
                    <input
                      id="import-image-file"
                      type="file"
                      className="hidden"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) {
                          setImportImage(file)
                        }
                      }}
                      disabled={isImportingImage}
                    />
                  </label>
                </div>

                {importImage && (
                  <div className="flex items-center justify-between p-3 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                    <div className="flex items-center gap-3">
                      <svg className="w-6 h-6 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <div>
                        <p className="text-sm font-medium text-blue-800 dark:text-blue-200">{importImage.name}</p>
                        <p className="text-xs text-blue-600 dark:text-blue-400">{(importImage.size / 1024 / 1024).toFixed(1)} MB</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setImportImage(null)
                        const fileInput = document.getElementById('import-image-file') as HTMLInputElement
                        if (fileInput) fileInput.value = ''
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleImportFromImage}
                  disabled={isImportingImage || !importImage}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 bg-orange-600 hover:bg-orange-700 disabled:bg-orange-400 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors duration-200"
                >
                  {isImportingImage ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Processing Image...
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      Extract Recipe from Image
                    </>
                  )}
                </button>
              </div>
            </>
          )}

          {importError && (
            <AlertBanner
              variant="error"
              description={importError}
              onDismiss={() => setImportError(null)}
              className="mt-3"
              isCompact
            />
          )}
        </div>
      )}

  <form id="recipe-form" onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Information */}
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
          <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-white">
            Basic Information
          </h2>

          <div className="space-y-4">
            <div>
              <label htmlFor="name" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
                Recipe Name *
              </label>
              <div className="relative">
                <input
                  type="text"
                  id="name"
                  name="name"
                  required
                  value={formData.name}
                  onChange={handleInputChange}
                  placeholder="Enter recipe name"
                  className={`w-full px-3 py-2 border rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors ${
                    nameExists ? 'border-yellow-300 dark:border-yellow-600' : 'border-gray-300 dark:border-gray-600'
                  }`}
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="words"
                  autoCorrect="off"
                  spellCheck="false"
                />
                {isCheckingName && (
                  <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                    <div className="w-4 h-4 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin"></div>
                  </div>
                )}
              </div>
              {nameExists && (
                <p className="text-xs text-yellow-600 dark:text-yellow-400 mt-1">
                  A public recipe with this name already exists
                </p>
              )}
            </div>

            <div>
              <label htmlFor="description" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
                Description *
              </label>
              <textarea
                id="description"
                name="description"
                required
                rows={5}
                value={formData.description}
                onChange={handleInputChange}
                placeholder="Brief description of your recipe"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors resize-none"
              />
            </div>

            <div>
              <label htmlFor="language" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
                Recipe Language *
              </label>
              <select
                id="language"
                name="language"
                required
                value={formData.language}
                onChange={handleInputChange}
                className="w-full rounded-lg border border-gray-200/50 bg-white/80 px-3 py-2 text-gray-900 shadow-sm transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 appearance-none dark:border-white/10 dark:bg-white/5 dark:text-gray-100 dark:focus:border-blue-400"
              >
                {SUPPORTED_LANGUAGES.map(language => (
                  <option key={language.code} value={language.code}>
                    {language.name} ({language.nativeName})
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1"></p>
            </div>
          </div>
        </div>

        {/* Ingredients and Instructions */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
            <label
              htmlFor="ingredients"
              className="block text-lg font-semibold mb-4 text-gray-900 dark:text-white"
            >
              Ingredients *
            </label>
            <div className="relative">
              <textarea
                id="ingredients"
                name="ingredients"
                required
                rows={10}
                value={formData.ingredients}
                onChange={handleInputChange}
                placeholder={`*Dry Ingredients
2 cups all-purpose flour
1 tsp baking powder
1/2 tsp salt

*Wet Ingredients
1/2 cup butter, softened
1 cup sugar
2 large eggs`}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors resize-none font-mono text-sm"
              />
              <div className="absolute bottom-2 right-2 text-xs text-gray-500 dark:text-gray-400">
                One item per line • Use *Category Name for sections
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
            <label
              htmlFor="instructions"
              className="block text-lg font-semibold mb-4 text-gray-900 dark:text-white"
            >
              Instructions *
            </label>
            <div className="relative">
              <textarea
                id="instructions"
                name="instructions"
                required
                rows={10}
                value={formData.instructions}
                onChange={handleInputChange}
                placeholder={`Preheat oven to 350°F
Mix dry ingredients in a bowl
Cream butter and sugar
Add eggs one at a time
Combine wet and dry ingredients
Bake for 25-30 minutes`}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors resize-none text-sm"
              />
              <div className="absolute bottom-2 right-2 text-xs text-gray-500 dark:text-gray-400">
                Each step on a new line
              </div>
            </div>
          </div>
        </div>

        {/* Additional Details */}
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
          <h3 className="text-lg font-semibold mb-4 text-gray-900 dark:text-white">
            Additional Details
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <div>
              <label htmlFor="prepTimeMinutes" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
                Prep Time (minutes)
              </label>
              <input
                type="number"
                id="prepTimeMinutes"
                name="prepTimeMinutes"
                min="1"
                value={formData.prepTimeMinutes || ''}
                onChange={handleInputChange}
                placeholder="30"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                autoComplete="off"
                inputMode="numeric"
              />
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Active prep time</p>
            </div>
            <div>
              <label htmlFor="cookTimeMinutes" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
                Cook Time (minutes)
              </label>
              <input
                type="number"
                id="cookTimeMinutes"
                name="cookTimeMinutes"
                min="1"
                value={formData.cookTimeMinutes || ''}
                onChange={handleInputChange}
                placeholder="25"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                autoComplete="off"
                inputMode="numeric"
              />
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Cooking/baking time</p>
            </div>
            <div>
              <label htmlFor="totalTimeMinutes" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
                Total Time (minutes)
              </label>
              <input
                type="number"
                id="totalTimeMinutes"
                name="totalTimeMinutes"
                min="1"
                value={formData.totalTimeMinutes || ''}
                onChange={handleInputChange}
                placeholder="55"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                autoComplete="off"
                inputMode="numeric"
              />
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Total recipe time</p>
            </div>

            <div>
              <label htmlFor="servings" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
                Servings
              </label>
              <input
                type="number"
                id="servings"
                name="servings"
                min="1"
                value={formData.servings || ''}
                onChange={handleInputChange}
                placeholder="4"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
                autoComplete="off"
                inputMode="numeric"
              />
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Leave empty to auto-infer</p>
            </div>
          </div>

          <div>
            <label htmlFor="image" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
              Image URL
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                id="image"
                name="image"
                value={apiService.constructImageUrl(formData.image || '')}
                onChange={handleInputChange}
                placeholder="https://example.com/my-recipe-image.jpg"
                className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
              />
              <div className="relative">
                <input
                  id="upload-image-file"
                  type="file"
                  className="hidden"
                  accept="image/*"
                  onChange={handleImageFileSelect}
                  disabled={isUploadingImage}
                />
                <button
                  type="button"
                  onClick={() => document.getElementById('upload-image-file')?.click()}
                  disabled={isUploadingImage}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-gray-600 hover:bg-gray-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors duration-200 whitespace-nowrap"
                >
                  {isUploadingImage ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      Uploading...
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                      </svg>
                      Upload Image
                    </>
                  )}
                </button>
              </div>
            </div>
            {uploadImageFile && (
              <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                Selected: {uploadImageFile.name} ({(uploadImageFile.size / 1024 / 1024).toFixed(1)} MB)
              </p>
            )}
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Add a URL to an image of your completed recipe or upload a file</p>
          </div>

          <div>
            <label htmlFor="sourceUrl" className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
              Source URL
            </label>
            <input
              type="url"
              id="sourceUrl"
              name="sourceUrl"
              value={formData.sourceUrl || ''}
              onChange={handleInputChange}
              placeholder="https://example.com/original-recipe"
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
              inputMode="url"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">URL of the original recipe or inspiration source</p>
          </div>

          {/* Privacy Settings */}
          {user && (
            <div>
              <label className="block text-sm font-medium mb-3 text-gray-900 dark:text-white">
                Recipe Privacy
              </label>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    id="privacy-public"
                    name="privacy"
                    checked={formData.isPublic === true}
                    onChange={() => handlePrivacyChange(true)}
                    className="mt-0.5 w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800"
                  />
                  <label htmlFor="privacy-public" className="flex-1 cursor-pointer">
                    <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
                      <GlobeAltIcon className="w-4 h-4" />
                      Public Recipe
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Anyone can view and copy this recipe. Great for sharing with the community.
                    </p>
                  </label>
                </div>

                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    id="privacy-private"
                    name="privacy"
                    checked={formData.isPublic === false}
                    onChange={() => handlePrivacyChange(false)}
                    className="mt-0.5 w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800"
                  />
                  <label htmlFor="privacy-private" className="flex-1 cursor-pointer">
                    <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
                      {household ? <HomeIcon className="w-4 h-4" /> : <LockClosedIcon className="w-4 h-4" />}
                      {household ? 'Household Recipe' : 'Private Recipe'}
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      {household
                        ? `Only you and your household (${household.name}) can view and edit this recipe.`
                        : 'Only you can view and edit this recipe.'}
                    </p>
                  </label>
                </div>

                {/* Privacy Error */}
                {privacyError && (
                  <AlertBanner
                    variant="error"
                    description={privacyError}
                    onDismiss={() => setPrivacyError(null)}
                    isCompact
                  />
                )}

                {/* Smart Privacy Message */}
                {privacyMessage && (
                  <AlertBanner
                    variant="info"
                    description={privacyMessage}
                    isCompact
                  />
                )}
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-2 text-gray-900 dark:text-white">
              Tags
            </label>
            <TagInput
              tags={formData.tags}
              onTagsChange={(tags) => setFormData(prev => ({ ...prev, tags }))}
              availableTags={availableTags}
              placeholder="Add tags like 'vegetarian', 'quick', 'dessert'..."
              disabled={loading}
            />
          </div>
        </div>

        {/* Actions */}
        <div
          className={`flex justify-center gap-3 pt-4 pb-24 ${canShowFloatingActions ? 'hidden' : ''}`}
          aria-hidden={canShowFloatingActions}
        >
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium rounded-lg transition-colors duration-200"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                {isEdit ? 'Updating...' : 'Creating...'}
              </>
            ) : (
              <>
                <CheckIcon className="w-4 h-4" />
                {isEdit ? 'Update Recipe' : 'Save Recipe'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCancel}
            disabled={loading}
            className="inline-flex items-center gap-2 px-6 py-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 text-gray-700 dark:text-gray-300 text-sm font-medium rounded-lg transition-colors duration-200"
          >
            Cancel
          </button>
        </div>
      </form>

      {/* Bottom Action Bar - Always visible like recipe detail page */}
      <div className="fixed bottom-0 left-0 right-0 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 z-40 safe-area-inset-bottom shadow-lg">
        <div className="flex items-center py-1">
          <button
            type="submit"
            form="recipe-form"
            disabled={loading || !isFormValid}
            className="flex-1 flex flex-col items-center gap-0 px-2 py-1 text-gray-600 dark:text-gray-400 hover:bg-green-500 hover:text-white dark:hover:bg-green-600 dark:hover:text-white transition-colors disabled:opacity-50 rounded-l-md"
          >
            {loading ? (
              <div className="w-4 h-4 border-2 border-gray-600 border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <CheckIcon className="w-4 h-4" />
            )}
            <span className="text-[10px] font-medium">
              {loading ? (isEdit ? 'Updating...' : 'Creating...') : (isEdit ? 'Update' : 'Save')}
            </span>
          </button>
          <button
            type="button"
            onClick={handleCancel}
            disabled={loading}
            className="flex-1 flex flex-col items-center gap-0 px-2 py-1 text-gray-600 dark:text-gray-400 hover:bg-red-500 hover:text-white dark:hover:bg-red-600 dark:hover:text-white transition-colors disabled:opacity-50 rounded-r-md"
          >
            <XMarkIcon className="w-4 h-4" />
            <span className="text-[10px] font-medium">Cancel</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default RecipeFormPage