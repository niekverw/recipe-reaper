import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { textLinkClass } from '../components/auth/formStyles'

const LAST_UPDATED = '2026-12-20'
const CONTACT_EMAIL: string = (import.meta.env.VITE_CONTACT_EMAIL ?? '').trim()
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

const sections: Section[] = [
  {
    id: 'collects',
    title: 'What the Reaper collects',
    aside: 'Only what the kitchen needs. No crystal ball.',
    body: (
      <>
        <ul>
          <li><strong>To run the app you signed up for:</strong> your username and password (hashed), your email and name if you give them or sign in with Google, and what you add: recipes, photos, comments, shopping lists, household and friends.</li>
          <li><strong>To keep it safe</strong> (our legitimate interest): server logs, backups, and IP addresses that attack the server.</li>
        </ul>
        <p>No ads, no tracking, no selling. The only cookie we set keeps you logged in. Some data is stored on your device so the app works offline.</p>
        <p>Your username is visible to others. Your household can also see your email, and friends can see your name. You choose who sees each recipe, but anyone with a photo’s exact link can open that photo.</p>
      </>
    )
  },
  {
    id: 'bite',
    title: 'Who else gets a bite',
    aside: 'The guest list for your data. We kept it short.',
    body: (
      <>
        <ul>
          <li><strong>Google:</strong> sign-in (if you use it) and the AI that reads and improves recipes</li>
          <li><strong>Groq:</strong> backup AI</li>
          <li><strong>Resend:</strong> password-reset emails</li>
          <li><strong>Cloudflare:</strong> carries and protects our traffic</li>
          <li><strong>Backblaze:</strong> backups</li>
        </ul>
        <p>They may process data in the US, under the EU–US Data Privacy Framework or Standard Contractual Clauses.</p>
      </>
    )
  },
  {
    id: 'leftovers',
    title: 'How long we keep the leftovers',
    aside: 'Even the Reaper cleans out the fridge.',
    body: (
      <ul>
        <li><strong>Your account and content:</strong> until you delete them. Photos of deleted recipes stay until we clear out unused files.</li>
        <li><strong>Your login:</strong> until you sign out, or haven’t visited for a little over a year.</li>
        <li><strong>Server logs:</strong> about 30 days. <strong>Backups:</strong> about 90 days.</li>
        <li><strong>Blocked IP addresses:</strong> as long as needed to keep attackers out.</li>
      </ul>
    )
  },
  {
    id: 'rights',
    title: 'Your rights',
    aside: 'Take your recipes and run. We won’t chase you.',
    body: (
      <>
        {/* The owner will add who runs the site (the GDPR controller) here. */}
        <p>You can see, correct, download or delete your data in <Link to="/settings" className={textLinkClass}>Settings</Link>. You can also object to how we use it or ask us to restrict that. Questions? <ContactEmail /></p>
        <p>Not happy with our answer? You can complain to the {ext(AP_URL, 'Autoriteit Persoonsgegevens')} or your own country’s data protection authority.</p>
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
