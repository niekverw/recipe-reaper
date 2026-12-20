import { Router, Request, Response, NextFunction } from 'express'
import multer from 'multer'
import { rateLimit } from 'express-rate-limit'
import { recipeController } from '../controllers/recipeController'
import { commentController } from '../controllers/commentController'
import { requireAuth, optionalAuth } from '../middleware/auth'
import { createError } from '../middleware/errorHandler'

// Helper function to conditionally apply auth based on environment
// Ensures NODE_ENV set at runtime takes precedence over .env file
const isTestEnvironment = () => {
  return process.env.NODE_ENV === 'test'
}

// Normalize ALLOW_PUBLIC_API to a boolean (case-insensitive)
const allowPublicApi = String(process.env.ALLOW_PUBLIC_API || '').toLowerCase() === 'true'

const conditionalAuth = (middleware: any) =>
  isTestEnvironment() ? optionalAuth : middleware

// Configure multer for handling file uploads in memory
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max file size
  },
  fileFilter: (req, file, cb) => {
    // Accept image files and HEIC files
    const allowedMimes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif']
    const allowedExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.heif']

    const fileExtension = file.originalname.toLowerCase().substring(file.originalname.lastIndexOf('.'))

    if (file.mimetype.startsWith('image/') ||
        allowedMimes.includes(file.mimetype) ||
        allowedExtensions.includes(fileExtension)) {
      cb(null, true)
    } else {
      cb(null, false)
    }
  }
})

export const recipeRoutes = Router()

// GET /api/recipes - List recipes with optional filters
// In production, require auth unless ALLOW_PUBLIC_API=true
const recipeListAuth = process.env.NODE_ENV === 'production' && !allowPublicApi
  ? requireAuth
  : optionalAuth
recipeRoutes.get('/', recipeListAuth, recipeController.getRecipes)

// GET /api/recipes/tags?scope= - Unique tags of the recipes the viewer can list (default: own recipes, or public when signed out)
// In production, require auth unless ALLOW_PUBLIC_API=true
// optionalAuth so the tags are limited to what the signed-in (or anonymous) viewer can see
const tagsAuth = process.env.NODE_ENV === 'production' && !allowPublicApi
  ? requireAuth
  : optionalAuth
recipeRoutes.get('/tags', tagsAuth, recipeController.getAllTags)

// GET /api/recipes/check-name - Check if recipe name exists in public recipes
// In production, require auth unless ALLOW_PUBLIC_API=true
const checkNameAuth = process.env.NODE_ENV === 'production' && !allowPublicApi
  ? requireAuth
  : (req: Request, res: Response, next: NextFunction) => next() // no auth required
recipeRoutes.get('/check-name', checkNameAuth, recipeController.checkRecipeName)

// POST /api/recipes - Create a new recipe (requires authentication in production)
recipeRoutes.post('/', conditionalAuth(requireAuth), recipeController.createRecipe)

// POST /api/recipes/scrape - Scrape recipe data from URL (requires authentication in production)
recipeRoutes.post('/scrape', conditionalAuth(requireAuth), recipeController.scrapeRecipe)

// POST /api/recipes/parse-text-gemini - Parse recipe data from text using Gemini (requires authentication in production)
recipeRoutes.post('/parse-text-gemini', conditionalAuth(requireAuth), recipeController.parseTextRecipeGemini)

// POST /api/recipes/parse-image - Parse recipe data from image using Vision API + Gemini (requires authentication in production)
recipeRoutes.post('/parse-image', conditionalAuth(requireAuth), upload.single('image'), recipeController.parseImageRecipe)

// POST /api/recipes/upload-image - Upload image and get URL (requires authentication in production)
recipeRoutes.post('/upload-image', conditionalAuth(requireAuth), upload.single('image'), recipeController.uploadImage)

// DELETE /api/recipes/delete-image/:filename - Delete uploaded image (requires authentication in production)
recipeRoutes.delete('/delete-image/:filename', conditionalAuth(requireAuth), recipeController.deleteImage)

// GET /api/recipes/:id - Get a specific recipe (public access for public recipes)
recipeRoutes.get('/:id', optionalAuth, recipeController.getRecipeById)

// Comments: signed in always (not conditionalAuth), and 404 for anyone who may not comment
recipeRoutes.get('/:id/comments', requireAuth, commentController.list)
// Optional photo (multipart field "photo"); same size and type rules as recipe images
// A file that is not an image is rejected (400), not silently dropped.
const commentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = file.originalname.toLowerCase().substring(file.originalname.lastIndexOf('.'))
    const ok = file.mimetype.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.heif'].includes(ext)
    if (ok) cb(null, true)
    else cb(Object.assign(new Error('Only photos can be attached'), { code: 'NOT_A_PHOTO' }))
  }
})
const commentPhoto = (req: Request, res: Response, next: NextFunction) =>
  commentUpload.single('photo')(req, res, (error: any) => {
    if (!error) return next()
    const message = error.code === 'LIMIT_FILE_SIZE' ? 'Photo is too large (max 10MB)'
      : error.code === 'NOT_A_PHOTO' ? 'Only photos can be attached' : 'Could not read the upload'
    next(createError(message, 400))
  })
// Photo comments cost image processing: at most 30 per user per 15 minutes (text-only comments are not counted).
// COMMENT_PHOTO_LIMIT overrides the limit (tests); under test it is otherwise effectively off.
const commentPhotoLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.COMMENT_PHOTO_LIMIT) || (process.env.NODE_ENV === 'test' ? 1_000_000 : 30),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.file,
  keyGenerator: (req) => String((req as any).user?.id || 'anonymous'),
  validate: { keyGeneratorIpFallback: false },
  handler: (_req, _res, next) => next(createError('Too many photo comments, try again in a few minutes', 429))
})
recipeRoutes.post('/:id/comments', requireAuth, commentPhoto, commentPhotoLimiter, commentController.create)

// POST /api/recipes/:id/copy - Copy a recipe (requires authentication in production)
recipeRoutes.post('/:id/copy', conditionalAuth(requireAuth), recipeController.copyRecipe)

// POST /api/recipes/:id/enhance - Enhance a recipe with AI (requires authentication in production)
recipeRoutes.post('/:id/enhance', conditionalAuth(requireAuth), recipeController.enhanceRecipe)

// PUT /api/recipes/:id - Update a recipe (requires authentication in production)
recipeRoutes.put('/:id', conditionalAuth(requireAuth), recipeController.updateRecipe)

// DELETE /api/recipes/:id - Delete a recipe (requires authentication in production)
recipeRoutes.delete('/:id', conditionalAuth(requireAuth), recipeController.deleteRecipe)