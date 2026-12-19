import { Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import FriendsTab from './components/FriendsTab'

/**
 * Social page. It only has the Friends tab so far, so it shows no tab bar.
 * Phase 6 adds the Feed tab: add a `{ key, label, Component }` entry here and render
 * a tab bar driven by `?tab=` when there is more than one.
 */
const TABS = [{ key: 'friends', label: 'Friends', Component: FriendsTab }]

function SocialPage() {
  const { user, isLoading } = useAuth()

  if (isLoading) return null
  if (!user) return <Navigate to="/login" replace />

  const { Component } = TABS[0]
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-24 sm:py-8">
      <h1 className="sr-only">Social</h1>
      <Component />
    </div>
  )
}

export default SocialPage
