import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getRandomLoadingHumor } from '../utils/humor'

function DashboardPage() {
  const navigate = useNavigate()
  const { user, household, isLoading } = useAuth()

  useEffect(() => {
    // Redirect to login if not authenticated
    if (!isLoading && !user) {
      navigate('/login')
    }
  }, [user, isLoading, navigate])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-stone-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent-600 mx-auto"></div>
          <p className="mt-2 text-stone-600 dark:text-stone-400">Loading...</p>
          <p className="text-sm text-stone-500 dark:text-stone-500 mt-2">
            {getRandomLoadingHumor()}
          </p>
        </div>
      </div>
    )
  }

  if (!user) {
    return null // Will redirect to login
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="max-w-4xl mx-auto">
        <div className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-6 mb-8">
          <h1 className="text-3xl font-bold text-stone-900 dark:text-stone-50 mb-2">
            Welcome back, {user.displayName}!
          </h1>
          <p className="text-stone-600 dark:text-stone-400">
            Ready to discover and organize your favorite recipes?
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div
            className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-6 cursor-pointer hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
            onClick={() => navigate('/')}
          >
            <div className="text-accent-600 dark:text-accent-400 mb-4">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-50 mb-2">Browse Recipes</h2>
            <p className="text-stone-600 dark:text-stone-400">Explore your recipe collection and discover new favorites.</p>
          </div>

          <div
            className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-6 cursor-pointer hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
            onClick={() => navigate('/add-recipe')}
          >
            <div className="text-accent-600 dark:text-accent-400 mb-4">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-50 mb-2">Add Recipe</h2>
            <p className="text-stone-600 dark:text-stone-400">Create a new recipe or import from a URL.</p>
          </div>

          <div
            className="bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-6 cursor-pointer hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
            onClick={() => navigate('/settings')}
          >
            <div className="text-accent-600 dark:text-accent-400 mb-4">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-50 mb-2">Settings</h2>
            <p className="text-stone-600 dark:text-stone-400">Manage your account and household settings.</p>
          </div>
        </div>

        {household && (
          <div className="mt-8 bg-surface rounded-xl border border-stone-200 dark:border-stone-800 p-6">
            <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-50 mb-2">Household</h2>
            <p className="text-stone-600 dark:text-stone-400">
              You're part of the <span className="font-medium">{household.name}</span> household.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default DashboardPage