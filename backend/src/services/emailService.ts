import { logger } from '../utils/logger'

const RESEND_ENDPOINT = 'https://api.resend.com/emails'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Sends transactional email through the Resend HTTP API.
 * Without RESEND_API_KEY (local dev, tests) the email is written to the log instead.
 */
export const emailService = {
  async sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
    const subject = 'Reset your Recipe Reaper password'
    const text = [
      'Someone asked to reset the password for your Recipe Reaper account.',
      '',
      `Open this link to choose a new password (valid for 1 hour):`,
      resetUrl,
      '',
      "If you didn't ask for this, you can ignore this email; your password won't change."
    ].join('\n')
    const safeUrl = escapeHtml(resetUrl)
    const html = `
      <p>Someone asked to reset the password for your Recipe Reaper account.</p>
      <p><a href="${safeUrl}">Choose a new password</a> (this link is valid for 1 hour).</p>
      <p style="color:#666;font-size:13px">Or paste this link into your browser:<br>${safeUrl}</p>
      <p style="color:#666;font-size:13px">If you didn't ask for this, you can ignore this email; your password won't change.</p>
    `

    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) {
      logger.info(`[email] RESEND_API_KEY not set; password reset link for ${to}: ${resetUrl}`)
      return
    }

    const from = process.env.EMAIL_FROM || 'Recipe Reaper <no-reply@recipereaper.app>'
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(10_000)
    })

    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(`Resend API error ${response.status}: ${body.slice(0, 300)}`)
    }
  }
}
