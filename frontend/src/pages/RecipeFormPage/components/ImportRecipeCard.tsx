import { MinusIcon, PlusIcon, Cog6ToothIcon } from '@heroicons/react/24/outline'
import { CSSProperties, MutableRefObject, Dispatch, SetStateAction } from 'react'
import AlertBanner from '../../../components/AlertBanner'
import { SUPPORTED_LANGUAGES, getLanguageName } from '../../../constants/languages'
import { IMPORT_TEXT_PLACEHOLDER } from '../constants/placeholders'
import BookmarkletTip from './BookmarkletTip'
import LoadingSpinner from './LoadingSpinner'

interface ImportRecipeCardProps {
  importType: 'url' | 'text' | 'image'
  setImportType: (type: 'url' | 'text' | 'image') => void
  importUrl: string
  setImportUrl: (value: string) => void
  importText: string
  setImportText: (value: string) => void
  importImage: File | null
  setImportImage: (file: File | null) => void
  importLanguage?: string
  setImportLanguage: (lang: string | undefined) => void
  hasManualImportLanguage: boolean
  setHasManualImportLanguage: (value: boolean) => void
  isImportSettingsOpen: boolean
  setIsImportSettingsOpen: Dispatch<SetStateAction<boolean>>
  importSettingsRef: MutableRefObject<HTMLDivElement | null>
  isUrlGeminiContextOpen: boolean
  setIsUrlGeminiContextOpen: Dispatch<SetStateAction<boolean>>
  urlGeminiContext: string
  setUrlGeminiContext: (value: string) => void
  canImportFromUrl: boolean
  isImporting: boolean
  isImportingGemini: boolean
  isImportingImage: boolean
  handleImport: () => void
  handleImportFromTextGemini: () => void
  handleImportFromImage: () => void
  importError: string | null
  setImportError: (value: string | null) => void
  isSmallScreen: boolean
  isBookmarkTipOpen: boolean
  setIsBookmarkTipOpen: (open: boolean) => void
  bookmarkCopyState: 'idle' | 'copied' | 'error'
  handleBookmarkletCopy: () => Promise<void>
  bookmarkTooltipStyle?: CSSProperties
  bookmarkTipRef: MutableRefObject<HTMLDivElement | null>
  bookmarkButtonRef: MutableRefObject<HTMLButtonElement | null>
}

const ImportRecipeCard = ({
  importType,
  setImportType,
  importUrl,
  setImportUrl,
  importText,
  setImportText,
  importImage,
  setImportImage,
  importLanguage,
  setImportLanguage,
  hasManualImportLanguage,
  setHasManualImportLanguage,
  isImportSettingsOpen,
  setIsImportSettingsOpen,
  importSettingsRef,
  isUrlGeminiContextOpen,
  setIsUrlGeminiContextOpen,
  urlGeminiContext,
  setUrlGeminiContext,
  canImportFromUrl,
  isImporting,
  isImportingGemini,
  isImportingImage,
  handleImport,
  handleImportFromTextGemini,
  handleImportFromImage,
  importError,
  setImportError,
  isSmallScreen,
  isBookmarkTipOpen,
  setIsBookmarkTipOpen,
  bookmarkCopyState,
  handleBookmarkletCopy,
  bookmarkTooltipStyle,
  bookmarkTipRef,
  bookmarkButtonRef
}: ImportRecipeCardProps) => (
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
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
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
                  : hasManualImportLanguage
                    ? 'Translation will stay as selected for this import'
                    : 'Recipe will be kept in its original language'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>

    <div className="flex mb-4 bg-blue-100 dark:bg-blue-800/30 rounded-lg p-1">
      {(['url', 'text', 'image'] as const).map(type => (
        <button
          key={type}
          type="button"
          onClick={() => setImportType(type)}
          className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors ${
            importType === type
              ? 'bg-white dark:bg-blue-900 text-blue-900 dark:text-blue-100 shadow-sm'
              : 'text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-100'
          }`}
        >
          {type.toUpperCase()}
        </button>
      ))}
    </div>

    {importType === 'url' && (
      <div>
        <p className="text-sm text-blue-700 dark:text-blue-300 mb-4">
          Paste a recipe URL to automatically fill in the form with recipe data from supported websites.
          <BookmarkletTip
            isSmallScreen={isSmallScreen}
            isBookmarkTipOpen={isBookmarkTipOpen}
            bookmarkTooltipStyle={bookmarkTooltipStyle}
            bookmarkCopyState={bookmarkCopyState}
            onToggle={() => setIsBookmarkTipOpen(!isBookmarkTipOpen)}
            onCopy={handleBookmarkletCopy}
            bookmarkTipRef={bookmarkTipRef}
            bookmarkButtonRef={bookmarkButtonRef}
          />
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
              onClick={() => setIsUrlGeminiContextOpen(prev => !prev)}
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
            onClick={() => !isImporting && handleImport()}
            aria-disabled={!canImportFromUrl}
            disabled={isImporting}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-white text-sm font-medium rounded-lg transition-colors duration-200 w-full sm:w-auto ${
              canImportFromUrl ? 'bg-blue-600 hover:bg-blue-700' : 'bg-blue-400 cursor-not-allowed'
            } ${isImporting ? 'opacity-80 cursor-not-allowed' : ''}`}
          >
            {isImporting ? (
              <>
                <LoadingSpinner />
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
      </div>
    )}

    {importType === 'text' && (
      <div>
        <p className="text-sm text-blue-700 dark:text-blue-300 mb-4">
          Paste recipe text from cookbooks, websites, or handwritten notes to automatically parse and fill in the form. Or describe your ingredients and cooking ideas to let AI generate a complete recipe with instructions and variations.
        </p>
        <div className="space-y-3">
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={IMPORT_TEXT_PLACEHOLDER}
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
                  <LoadingSpinner />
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
      </div>
    )}

    {importType === 'image' && (
      <div>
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
                <LoadingSpinner />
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
      </div>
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
)

export default ImportRecipeCard
