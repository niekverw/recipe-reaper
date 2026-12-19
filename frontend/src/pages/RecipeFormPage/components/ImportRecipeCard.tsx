import { MinusIcon, PlusIcon, Cog6ToothIcon } from '@heroicons/react/24/outline'
import { CSSProperties, MutableRefObject, Dispatch, SetStateAction } from 'react'
import AlertBanner from '../../../components/AlertBanner'
import { SUPPORTED_LANGUAGES, getLanguageName } from '../../../constants/languages'
import { IMPORT_TEXT_PLACEHOLDER } from '../constants/placeholders'
import BookmarkletTip from './BookmarkletTip'
import LoadingSpinner from './LoadingSpinner'
import { buttonClass } from '../../../components/ui/Button'
import { FIELD, FIELD_H, FIELD_AREA, LABEL } from '../../../components/ui/fieldStyles'

interface ImportRecipeCardProps {
  /** 'reimport' = slim URL-only variant used when editing a URL-imported recipe */
  mode?: 'create' | 'reimport'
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
  includePageText: boolean
  setIncludePageText: (value: boolean) => void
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
  mode = 'create',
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
  includePageText,
  setIncludePageText,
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
}: ImportRecipeCardProps) => {
  const isReimport = mode === 'reimport'
  return (
  <div className="relative mb-8 rounded-xl border border-stone-200 bg-surface p-5 sm:p-6 dark:border-stone-800">
    <div className="flex items-start justify-between mb-4">
      <div>
        <h2 className="text-heading text-stone-900 dark:text-stone-50">
          {isReimport ? 'Re-import from source' : 'Import Recipe'}
        </h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          {isReimport
            ? 'Fetch the source page again and load it into this form. Nothing is saved until you click Update.'
            : 'Quickly fill in the form by importing recipes from different sources.'}
        </p>
      </div>
      <div className="relative" ref={importSettingsRef}>
        <button
          type="button"
          onClick={() => setIsImportSettingsOpen(prev => !prev)}
          aria-label="Import settings"
          aria-haspopup="dialog"
          aria-expanded={isImportSettingsOpen}
          className={buttonClass({ variant: isImportSettingsOpen ? 'secondary' : 'ghost', iconOnly: true })}
        >
          <Cog6ToothIcon aria-hidden="true" />
        </button>

        {isImportSettingsOpen && (
          <div className="absolute right-0 mt-2 w-72 rounded-xl border border-stone-200 bg-surface p-4 shadow-[0_8px_24px_-12px_rgb(28_25_23/0.3)] z-20 dark:border-stone-700">
            <div className="flex items-start justify-between mb-3">
              <div>
                <p className="text-sm font-semibold text-stone-900 dark:text-stone-50">
                  Import Settings
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Note: You can change the defaults in your user profile.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsImportSettingsOpen(false)}
                aria-label="Close import settings"
                className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                Translation Language
              </label>
              <select
                value={importLanguage || ''}
                onChange={(e) => {
                  setHasManualImportLanguage(true)
                  setImportLanguage(e.target.value || undefined)
                }}
                className={`${FIELD} ${FIELD_H}`}
              >
                <option value="">Original Language (No Translation)</option>
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name} ({lang.nativeName})
                  </option>
                ))}
              </select>
              <p className="text-xs text-stone-500 dark:text-stone-400">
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

    {!isReimport && (
    <div className="mb-5 flex gap-0.5 rounded-lg bg-stone-900/[0.04] p-0.5 dark:bg-white/[0.05]">
      {(['url', 'text', 'image'] as const).map(type => (
        <button
          key={type}
          type="button"
          onClick={() => setImportType(type)}
          aria-pressed={importType === type}
          className={`h-8 flex-1 rounded-md px-3 text-sm font-medium transition-colors pointer-coarse:h-9 ${
            importType === type
              ? 'bg-surface text-stone-900 shadow-[0_1px_2px_rgb(28_25_23/0.08)] ring-1 ring-stone-200 dark:text-stone-50 dark:ring-stone-700'
              : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
          }`}
        >
          {type === 'url' ? 'URL' : type === 'text' ? 'Text' : 'Image'}
        </button>
      ))}
    </div>
    )}

    {importType === 'url' && (
      <div>
        <p className="text-sm text-stone-600 dark:text-stone-400 mb-4">
          {isReimport
            ? 'The recipe name, description, ingredients, instructions, times and servings will be replaced. Tags, privacy and the current photo are kept.'
            : 'Paste a recipe URL to automatically fill in the form with recipe data from supported websites.'}
          {!isReimport && <BookmarkletTip
            isSmallScreen={isSmallScreen}
            isBookmarkTipOpen={isBookmarkTipOpen}
            bookmarkTooltipStyle={bookmarkTooltipStyle}
            bookmarkCopyState={bookmarkCopyState}
            onToggle={() => setIsBookmarkTipOpen(!isBookmarkTipOpen)}
            onCopy={handleBookmarkletCopy}
            bookmarkTipRef={bookmarkTipRef}
            bookmarkButtonRef={bookmarkButtonRef}
          />}
        </p>
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <input
              type="text"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="https://example.com/recipe"
              className={`${FIELD} ${FIELD_H} flex-1`}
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
              className={buttonClass({ variant: 'secondary', iconOnly: true, className: isUrlGeminiContextOpen ? '!bg-accent-50 !text-accent-800 !ring-accent-300 dark:!bg-accent-500/15 dark:!text-accent-200 dark:!ring-accent-500/40' : '' })}
              aria-expanded={isUrlGeminiContextOpen}
              aria-controls="url-gemini-extra-context"
              aria-label={isUrlGeminiContextOpen ? 'Hide extra Gemini note' : 'Add note for Gemini'}
              disabled={isImporting}
            >
              {isUrlGeminiContextOpen ? (
                <MinusIcon aria-hidden="true" />
              ) : (
                <PlusIcon aria-hidden="true" />
              )}
            </button>
          </div>
          {isUrlGeminiContextOpen && (
            <div
              className="w-full"
              id="url-gemini-extra-context"
            >
              <label
                htmlFor="url-gemini-context"
                className={LABEL}
              >
                Extra description or instructions (optional)
              </label>
              <textarea
                id="url-gemini-context"
                value={urlGeminiContext}
                onChange={(e) => setUrlGeminiContext(e.target.value)}
                rows={3}
                className={`${FIELD} ${FIELD_AREA}`}
                placeholder="The URL scraper doesn't always capture the full recipe description. Add the complete description here along with any special instructions, tips, or notes for a more comprehensive import."
                disabled={isImporting}
              />
            </div>
          )}
          <label
            htmlFor="url-include-page-text"
            className="flex items-center gap-2 text-sm text-stone-700 dark:text-stone-300"
          >
            <input
              id="url-include-page-text"
              type="checkbox"
              checked={includePageText}
              onChange={(e) => setIncludePageText(e.target.checked)}
              disabled={isImporting}
              className="h-4 w-4 rounded border-stone-300 text-accent-600 focus:ring-accent-500 dark:border-stone-600 dark:bg-stone-800"
            />
            Include article text &amp; notes from the page
          </label>
          <button
            type="button"
            onClick={() => !isImporting && handleImport()}
            aria-disabled={!canImportFromUrl}
            disabled={isImporting}
            className={buttonClass({ variant: 'primary', className: 'w-full sm:w-auto sm:self-start' })}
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
                {isReimport ? 'Re-import' : 'Import'}
              </>
            )}
          </button>
        </div>
      </div>
    )}

    {!isReimport && importType === 'text' && (
      <div>
        <p className="text-sm text-stone-600 dark:text-stone-400 mb-4">
          Paste recipe text from cookbooks, websites, or handwritten notes to automatically parse and fill in the form. Or describe your ingredients and cooking ideas to let AI generate a complete recipe with instructions and variations.
        </p>
        <div className="space-y-3">
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={IMPORT_TEXT_PLACEHOLDER}
            rows={8}
            className={`${FIELD} ${FIELD_AREA} resize-none`}
            disabled={isImporting || isImportingGemini}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleImportFromTextGemini}
              disabled={isImporting || isImportingGemini || !importText.trim()}
              className={buttonClass({ variant: 'primary' })}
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

    {!isReimport && importType === 'image' && (
      <div>
        <p className="text-sm text-stone-600 dark:text-stone-400 mb-4">
          Upload a photo of a recipe from a book, handwritten notes, or screenshot. The AI will extract the text and convert it to a structured recipe.
        </p>
        <div className="space-y-3">
          <div className="flex flex-col items-center justify-center w-full">
            <label
              htmlFor="import-image-file"
              className="flex h-48 w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-stone-900/[0.02] transition-colors hover:border-stone-400 hover:bg-stone-900/[0.04] dark:border-stone-700 dark:bg-white/[0.02] dark:hover:border-stone-600"
            >
              <div className="flex flex-col items-center justify-center pt-5 pb-6">
                <svg className="w-8 h-8 mb-3 text-stone-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <p className="mb-1 text-sm text-stone-600 dark:text-stone-300">
                  <span className="font-semibold text-stone-900 dark:text-stone-50">Click to upload</span> or drag and drop
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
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
            <div className="flex items-center justify-between rounded-lg p-3 ring-1 ring-inset ring-stone-200 dark:ring-stone-700">
              <div className="flex items-center gap-3">
                <svg className="w-6 h-6 text-stone-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <div>
                  <p className="text-sm font-medium text-stone-900 dark:text-stone-50">{importImage.name}</p>
                  <p className="text-xs tabular-nums text-stone-500 dark:text-stone-400">{(importImage.size / 1024 / 1024).toFixed(1)} MB</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setImportImage(null)
                  const fileInput = document.getElementById('import-image-file') as HTMLInputElement
                  if (fileInput) fileInput.value = ''
                }}
                aria-label="Remove image"
                className={buttonClass({ variant: 'ghost', size: 'sm', iconOnly: true })}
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
            className={buttonClass({ variant: 'primary', fullWidth: true })}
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
}

export default ImportRecipeCard
