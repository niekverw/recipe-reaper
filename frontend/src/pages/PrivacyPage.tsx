import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { textLinkClass } from '../components/auth/formStyles'

const LAST_UPDATED = '2026-12-20'
const CONTACT_EMAIL: string = (import.meta.env.VITE_CONTACT_EMAIL ?? '').trim()
// Facts from the GDPR audit (.handoffs/39, 43). Keep in sync with SESSION_MAX_AGE_DAYS (backend/src/index.ts, root .env).
const SESSION_DAYS = 90
const AP_URL = 'https://autoriteitpersoonsgegevens.nl/en'

function ContactEmail() {
  if (!CONTACT_EMAIL) {
    return <strong className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">[contact email not configured]</strong>
  }
  return <a href={`mailto:${CONTACT_EMAIL}`} className={textLinkClass}>{CONTACT_EMAIL}</a>
}

const ext = (href: string, label: string) => (
  <a href={href} target="_blank" rel="noreferrer" className={textLinkClass}>{label}</a>
)

interface Section { id: string; title: string; aside: string; body: ReactNode }

const processors: { name: string; what: string }[] = [
  { name: 'Google', what: 'Sign in with Google (if you choose it) and the Gemini AI that reads recipe text, web pages and photos when you import, translate or enhance a recipe or ask for chef’s notes.' },
  { name: 'Groq', what: 'A backup AI service that receives the same recipe text, page text or photo when Gemini is busy, slow or unavailable.' },
  { name: 'Resend', what: 'Sends the password-reset email (your email address and the reset link). Only used if you gave an email address.' },
  { name: 'Cloudflare', what: 'Carries all traffic between you and the app (so it sees IP addresses and requests in transit) and blocks abusive IP addresses.' },
  { name: 'Backblaze', what: 'Stores backups of the database and of uploaded photos.' }
]

const sections: Section[] = [
  {
    id: 'who',
    title: 'Summoning the Reaper',
    aside: 'No candles needed. The ghost in the machine has an inbox.',
    body: (
      <>
        {/* The owner will add who runs the site (the GDPR controller) here. */}
        <p>Recipe Reaper is a small, self-hosted project.</p>
        <p>Questions or requests about your data: <ContactEmail /></p>
      </>
    )
  },
  {
    id: 'collects',
    title: 'What the Reaper collects',
    aside: 'Only what the kitchen needs. No crystal ball.',
    body: (
      <>
        <ul>
          <li><strong>Account:</strong> a username (public), a password (stored only as a hash, never readable), and optionally an email address and a display name. If you sign in with Google we store your Google ID, email and name.</li>
          <li><strong>Your content:</strong> recipes, including the raw text or web-page text you pasted or imported, tags, notes and visibility settings; photos; comments and comment photos; shopping lists.</li>
          <li><strong>Sharing:</strong> your household (its name and members) and friendships between households.</li>
          <li><strong>Technical:</strong> a login session, your language preference, and IP addresses of visitors that trigger our security blocking (see below).</li>
          <li><strong>Backups</strong> of all of the above.</li>
        </ul>
        <p>Photos are re-encoded when stored, which removes camera metadata such as GPS location. A photo you upload for AI import is also re-encoded and downsized, without that metadata, before it is sent to the AI provider.</p>
        <p>Free text can contain anything you type. Please don’t put sensitive personal data in recipes or comments.</p>
      </>
    )
  },
  {
    id: 'why',
    title: 'Why the Reaper needs it',
    aside: 'Every byte has to earn its place at the table.',
    body: (
      <>
        <ul>
          <li><strong>Providing the app you signed up for</strong> (legal basis: performance of a contract): your account, recipes, photos, comments, shopping lists, household and friend features, AI-assisted import, and password-reset emails.</li>
          <li><strong>Keeping the service secure</strong> (legal basis: legitimate interest): login sessions, rate limiting, and blocking IP addresses that probe the server for vulnerabilities, plus backups so your recipes survive a disk failure.</li>
        </ul>
        <p>We do not sell your data, show ads, or build advertising profiles.</p>
      </>
    )
  },
  {
    id: 'public',
    title: 'What the neighbours can see',
    aside: 'Cooking is social. Privacy settings are too.',
    body: (
      <ul>
        <li>Your <strong>username</strong> is shown with your recipes and comments to anyone who can see them, and other users can find it by search. Your <strong>display name</strong>, if set, is shown only to your own household and to friend households. Your household’s name is shown to people who see your recipes in their feed. Your email address is shown only to members of your own household.</li>
        <li>Recipes set to <strong>Public</strong> are visible to everyone, including people who are not signed in. <strong>Friends</strong> recipes (the default for new recipes) are visible to your household and to friend households. <strong>Household</strong> recipes are visible only to your own household; recipes you save from someone else start as Household. A share link shows a recipe to anyone who has it.</li>
        <li>Comments (and comment photos) are visible only to signed-in members of the recipe owner’s household and of its friend households, not to public visitors or people with a share link.</li>
        <li>Recipe photos are served by an unguessable web address. Anyone who has that exact address can open the photo, even if the recipe itself is not public.</li>
      </ul>
    )
  },
  {
    id: 'bite',
    title: 'Who else gets a bite',
    aside: 'The guest list for your data. We kept it short.',
    body: (
      <>
        <p>We use these service providers (“processors”) to run the app:</p>
        <ul>
          {processors.map(p => <li key={p.name}><strong>{p.name}:</strong> {p.what}</li>)}
        </ul>
        <p>When you import a recipe from a web address, our server also fetches that page, so the website you named sees our server’s address (not your personal data).</p>
        <p>These providers are based in, or may process data in, the United States. Where data leaves the European Economic Area, we rely on safeguards such as the EU–US Data Privacy Framework or Standard Contractual Clauses. Details are in each provider’s own privacy policy.</p>
      </>
    )
  },
  {
    id: 'leftovers',
    title: 'How long we keep the leftovers',
    aside: 'Nothing is kept for fun. Some things are kept for safety.',
    body: (
      <ul>
        <li><strong>Account and content:</strong> until you delete them or delete your account. Photo files of a recipe you deleted, or of a photo you replaced, are not removed right away: they stay on our server until we clear out unused files.</li>
        <li><strong>Login session:</strong> stays valid for up to {SESSION_DAYS} days after your last visit, or until you sign out or change your password.</li>
        <li><strong>Password-reset links:</strong> valid for 1 hour and stored only as a hash.</li>
        <li><strong>Server logs:</strong> kept for about 30 days. They record errors and security events, not your recipes.</li>
        <li><strong>Blocked IP addresses:</strong> addresses that probe the server for vulnerabilities are blocked and kept without a fixed expiry; they are not linked to accounts.</li>
        <li><strong>Backups:</strong> database backups are deleted after about 90 days. Photo files that are deleted from our server, for example with your account, are removed from the photo backup about 90 days after the file is deleted. Until then they remain in backups, which we only use to recover from a failure.</li>
      </ul>
    )
  },
  {
    id: 'cookies',
    title: 'Crumbs on your device',
    aside: 'The only cookie here is the one that keeps you logged in.',
    body: (
      <>
        <p>We set one cookie: a strictly necessary login cookie so the app knows who you are. Because it is strictly necessary, no consent banner is needed. Cloudflare, which carries our traffic, may set its own strictly necessary security cookie, and Google sets its own cookies on its own site if you choose Sign in with Google.</p>
        <p>Your browser also stores data on your device for the app to work: your theme choice and install-prompt preferences, an unsaved recipe draft, recently viewed recipes, cached recipe photos, a short technical log of page speed and app requests, and an offline copy of your shopping list (so the app works in the supermarket without signal). Your recipes, photos, draft, shopping list and the request log are cleared from the device when you sign out or delete your account; the theme, install preferences and page-speed numbers stay, because they contain nothing about you.</p>
        <p>There is no tracking, no advertising and no analytics. Page-speed measurements stay on your device and are never sent to us.</p>
      </>
    )
  },
  {
    id: 'harvest',
    title: 'Harvesting your own data',
    aside: 'Take your recipes and run. We won’t chase you.',
    body: (
      <>
        <p>Signed in, go to <Link to="/settings" className={textLinkClass}>Settings</Link>:</p>
        <ul>
          <li><strong>Download my data</strong> gives you a file (JSON) with your account details, household, recipes (including original import text), shopping list items, comments and friendships. Photos are listed by their address rather than included in the file.</li>
          <li><strong>Delete account</strong> immediately and permanently deletes your account, recipes and their photos, comments (including other people’s comments on your recipes), your shopping list items and your household membership; if you are the last member, the household is removed too. Recipes that friends saved from you stay with them, including their photo. Backup copies are removed after about 90 days. This cannot be undone.</li>
          <li>You can edit your display name, username, email and password in Settings at any time (if you sign in with Google, your email address can’t be changed here).</li>
        </ul>
        <p>Prefer email? Write to <ContactEmail /> and we’ll respond within one month.</p>
      </>
    )
  },
  {
    id: 'rights',
    title: 'Your rights',
    aside: 'You are in charge. The Reaper just does the dishes.',
    body: (
      <>
        <p>Under the GDPR you have the right to:</p>
        <ul>
          <li>access the data we hold about you;</li>
          <li>have inaccurate data corrected;</li>
          <li>have your data erased;</li>
          <li>receive your data in a portable format;</li>
          <li>object to processing based on legitimate interest, and ask us to restrict processing.</li>
        </ul>
        <p>You can use most of these yourself in Settings, or contact us (see above). If you think we handle your data wrongly, you can complain to the Dutch data protection authority, the {ext(AP_URL, 'Autoriteit Persoonsgegevens')}, or to the authority in your own country. You can also withdraw from the service at any time by deleting your account.</p>
      </>
    )
  }
]

function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 pt-5 pb-8 sm:pt-8">
      <div className="space-y-2 border-b border-stone-200 pb-5 dark:border-stone-800">
        <h1 className="text-title text-stone-900 dark:text-stone-50">Privacy: what we store and why</h1>
        <p className="text-sm text-stone-500 dark:text-stone-400">"Even reapers have paperwork. This is ours." Last updated {LAST_UPDATED}.</p>
        <p className="text-base text-stone-600 dark:text-stone-400">
          The short version: we keep what the app needs to work, share it only with the providers listed below, and you can download or delete everything yourself.
        </p>
      </div>

      {sections.map(({ id, title, aside, body }) => (
        <section key={id} aria-labelledby={`privacy-${id}`} className="rounded-xl border border-stone-200 bg-surface p-5 sm:p-6 dark:border-stone-800">
          <h2 id={`privacy-${id}`} className="text-heading text-stone-900 dark:text-stone-50">{title}</h2>
          <p className="mb-3 text-xs italic text-stone-500 dark:text-stone-400">{aside}</p>
          <div className="space-y-3 text-sm text-stone-700 dark:text-stone-200 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
            {body}
          </div>
        </section>
      ))}

      <div className="text-center">
        <Link to="/" className={textLinkClass}>← Back to recipes</Link>
      </div>
    </div>
  )
}

export default PrivacyPage
