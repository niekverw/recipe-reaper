import { ImageSizes, generateSrcSet, generateWebPSrcSet, generateSizes } from '../utils/imageUtils'

interface ResponsiveImageProps {
  src: string
  alt: string
  imageSizes?: ImageSizes
  blurDataUrl?: string
  className?: string
  context?: 'grid' | 'list' | 'detail'
  loading?: 'lazy' | 'eager'
  fetchPriority?: 'auto' | 'low' | 'high'
  decoding?: 'async' | 'sync' | 'auto'
  onClick?: (e?: React.MouseEvent) => void
  onError?: (e: React.SyntheticEvent<HTMLImageElement>) => void
  objectFit?: 'cover' | 'contain' | 'fill' | 'none' | 'scale-down'
  disableAspectRatio?: boolean
  imageClassName?: string
}

export default function ResponsiveImage({
  src,
  alt,
  imageSizes,
  blurDataUrl,
  className = '',
  context = 'grid',
  loading,
  fetchPriority = 'auto',
  decoding = 'async',
  onClick,
  onError,
  objectFit = 'cover',
  disableAspectRatio = false,
  imageClassName
}: ResponsiveImageProps) {
  const dimensionSource = imageSizes
    ? (imageSizes.large ?? imageSizes.medium ?? imageSizes.small)
    : undefined

  const intrinsicWidth = dimensionSource?.width
  const intrinsicHeight =
    !dimensionSource?.height && dimensionSource?.width
      ? Math.round(dimensionSource.width * 0.75)
      : dimensionSource?.height

  const resolvedLoading = loading ?? (fetchPriority === 'high' ? 'eager' : 'lazy')

  // Tiny blur placeholder as a plain background; upscaling a ~20px image is already blurry (no CSS filter).
  const containerStyle: React.CSSProperties = {}
  if (blurDataUrl) {
    containerStyle.backgroundImage = `url(${blurDataUrl})`
    containerStyle.backgroundSize = 'cover'
    containerStyle.backgroundPosition = 'center'
  }
  if (!disableAspectRatio && intrinsicWidth && intrinsicHeight) {
    containerStyle.aspectRatio = `${intrinsicWidth} / ${intrinsicHeight}`
  }

  const sizeClass = disableAspectRatio ? 'w-full h-auto' : 'w-full h-full'
  const objectFitClass =
    objectFit === 'contain' ? 'object-contain'
      : objectFit === 'fill' ? 'object-fill'
        : objectFit === 'none' ? 'object-none'
          : objectFit === 'scale-down' ? 'object-scale-down'
            : 'object-cover'

  const combinedImageClassName = `${sizeClass} ${objectFitClass} block ${imageClassName ?? ''}`.trim()

  // If we have image sizes with WebP support, use <picture> element
  if (imageSizes) {
    const webpSrcSet = generateWebPSrcSet(imageSizes)
    const jpegSrcSet = generateSrcSet(imageSizes)
    const sizes = generateSizes(context)

    return (
      <div
        className={className}
        onClick={onClick}
        style={containerStyle}
      >
  <picture className={sizeClass}>
          {/* WebP source if available */}
          {webpSrcSet && (
            <source
              srcSet={webpSrcSet}
              sizes={sizes}
              type="image/webp"
            />
          )}

          {/* JPEG fallback */}
          <img
            src={src}
            srcSet={jpegSrcSet}
            sizes={sizes}
            alt={alt}
            loading={resolvedLoading}
            fetchPriority={fetchPriority}
            decoding={decoding}
            onError={onError}
            className={combinedImageClassName}
            width={intrinsicWidth}
            height={intrinsicHeight}
          />
        </picture>
      </div>
    )
  }

  // Fallback for simple images without size variants
  return (
    <div
      className={className}
      onClick={onClick}
      style={containerStyle}
    >
      <img
        src={src}
        alt={alt}
        loading={resolvedLoading}
        fetchPriority={fetchPriority}
        decoding={decoding}
        onError={onError}
        className={combinedImageClassName}
        width={intrinsicWidth}
        height={intrinsicHeight}
      />
    </div>
  )
}