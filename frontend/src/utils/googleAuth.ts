import { generatePKCEPair } from './pkce'

/** Redirects the browser into the Google sign-in flow (PKCE). Throws if the PKCE pair can't be generated. */
export async function startGoogleSignIn(): Promise<void> {
  const { codeVerifier, codeChallenge } = await generatePKCEPair()
  const baseUrl = import.meta.env.VITE_API_BASE_URL || '/api'
  window.location.href = `${baseUrl}/auth/google?code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256&code_verifier=${encodeURIComponent(codeVerifier)}`
}
