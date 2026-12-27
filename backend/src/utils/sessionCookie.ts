/**
 * Session cookie security flags. COOKIE_SECURE unset or empty: secure in production.
 * 'false' is for plain HTTP (localhost/LAN), where a secure cookie is never sent; 'true' behind HTTPS.
 */
export function sessionCookieSecurity(env: NodeJS.ProcessEnv = process.env): { secure: boolean; sameSite: 'none' | 'lax' } {
  const override = env.COOKIE_SECURE?.trim().toLowerCase()
  const secure = override === 'true' || (override !== 'false' && env.NODE_ENV === 'production')
  return { secure, sameSite: secure ? 'none' : 'lax' } // 'none' (cross-site, for OAuth) requires secure
}
