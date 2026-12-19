/** Base URL of the frontend, used for redirects and links in emails. */
export function getFrontendUrl(): string {
  return process.env.NODE_ENV === 'production'
    ? process.env.FRONTEND_URL?.split(',')[0]?.trim() || 'https://recipereaper.app'
    : 'http://localhost:5173'
}
