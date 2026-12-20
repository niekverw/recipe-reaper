/** Comment photos are served by the authenticated API (`/api/comments/:id/image`), so they follow the API base URL. */
export function commentPhotoSrc(imageUrl: string): string {
  const base = import.meta.env.VITE_API_BASE_URL || '/api'
  return `${base}${imageUrl.replace(/^\/api/, '')}`
}
