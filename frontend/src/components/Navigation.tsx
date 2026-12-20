import { useEffect } from 'react'
import { Link as RouterLink, useLocation } from 'react-router-dom'
import { SunIcon, MoonIcon, PlusIcon, HomeIcon, UserIcon, ShoppingBagIcon, UsersIcon } from '@heroicons/react/24/outline'
import { useTheme } from '../contexts/ThemeContext'
import { useAuth } from '../contexts/AuthContext'
import { useFriends } from '../hooks/useFriends'
import { useFriendRefresh } from '../hooks/useFriendRefresh'
import Logo from './Logo'
import { buttonClass, IconButton } from './ui/Button'

interface NavigationProps {}

function Navigation({}: NavigationProps) {
  const location = useLocation()
  const { isDark, toggleTheme } = useTheme()
  const { user } = useAuth()
  const navName = user ? user.displayName || (user.username ? `@${user.username}` : '') : ''
  const { data: friends } = useFriends(!!user)
  const requestCount = friends?.incoming.length ?? 0
  const { adoptHousehold } = useFriendRefresh()
  // Friends or requests only exist for a user with a household; a request received while the app is open
  // makes the server create one, so reload the user to notice
  const hasFriendData = !!friends && friends.friends.length + friends.incoming.length + friends.outgoing.length > 0
  useEffect(() => {
    if (hasFriendData) void adoptHousehold()
  }, [hasFriendData, adoptHousehold])

  const navItems = user
    ? []
    : [
        { name: 'Public Recipes', path: '/' },
      ]

  /** Quiet nav link; `iconOnMobile` collapses to a square icon button below sm. */
  const navLink = (active: boolean, iconOnMobile = true) =>
    buttonClass({
      variant: 'ghost',
      size: 'sm',
      className: `${iconOnMobile ? 'max-sm:w-10 max-sm:px-0' : ''} ${active ? '!bg-stone-900/[0.06] !text-stone-900 dark:!bg-white/[0.08] dark:!text-stone-50' : ''}`,
    })

  return (
    // Fixed on mobile so it stays pinned; sticky from sm up. Solid background (no backdrop blur: expensive on Retina Safari).
    <nav className="fixed top-0 left-0 right-0 z-50 border-b border-stone-200/80 bg-canvas dark:border-stone-800 sm:sticky">
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex justify-between items-center h-16 gap-2">
          <RouterLink to="/" className="flex items-center gap-2 rounded-md text-stone-900 dark:text-stone-50" aria-label="Recipe Reaper home">
            <Logo className="h-9 w-9" />
            <span className="hidden font-serif text-lg font-semibold tracking-tight md:inline">Recipe Reaper</span>
          </RouterLink>

          <div className="flex items-center gap-1 sm:gap-1.5">
            {navItems.map((item) => {
              const active = location.pathname === item.path
              return (
                <RouterLink key={item.path} to={item.path} aria-current={active ? 'page' : undefined} className={navLink(active, false)}>
                  {item.name}
                </RouterLink>
              )
            })}

            {user && (
              <>
                <RouterLink
                  to="/"
                  aria-label="Recipes"
                  title="Recipes"
                  aria-current={location.pathname === '/' ? 'page' : undefined}
                  className={navLink(location.pathname === '/')}
                >
                  <HomeIcon aria-hidden="true" />
                  <span className="hidden sm:inline">Recipes</span>
                </RouterLink>

                <RouterLink
                  to="/shopping-list"
                  aria-label="Shopping List"
                  title="Shopping List"
                  aria-current={location.pathname === '/shopping-list' ? 'page' : undefined}
                  className={navLink(location.pathname === '/shopping-list')}
                >
                  <ShoppingBagIcon aria-hidden="true" />
                  <span className="hidden sm:inline">Shopping List</span>
                </RouterLink>

                <RouterLink
                  to="/social"
                  aria-label={requestCount > 0 ? `Social, ${requestCount} friend ${requestCount === 1 ? 'request' : 'requests'}` : 'Social'}
                  title="Social"
                  aria-current={location.pathname.startsWith('/social') ? 'page' : undefined}
                  className={`relative ${navLink(location.pathname.startsWith('/social'))}`}
                >
                  <UsersIcon aria-hidden="true" />
                  <span className="hidden sm:inline">Social</span>
                  {requestCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-600 px-1 text-[0.625rem] font-semibold leading-none text-white dark:bg-accent-500"
                    >
                      {requestCount}
                    </span>
                  )}
                </RouterLink>

                <RouterLink
                  to="/add-recipe"
                  aria-label="Add Recipe"
                  title="Add Recipe"
                  className={buttonClass({ variant: 'primary', size: 'sm', className: 'ml-1 max-sm:w-10 max-sm:px-0' })}
                >
                  <PlusIcon aria-hidden="true" />
                  <span className="hidden sm:inline">Add Recipe</span>
                </RouterLink>
              </>
            )}

            <div className="ml-1 flex items-center gap-1 border-l border-stone-200 pl-2 sm:ml-2 sm:pl-3 dark:border-stone-800">
              {user ? (
                <RouterLink
                  to="/settings"
                  aria-label={navName || 'Settings'}
                  title={navName || 'Settings'}
                  aria-current={location.pathname === '/settings' ? 'page' : undefined}
                  className={navLink(location.pathname === '/settings')}
                >
                  <UserIcon aria-hidden="true" />
                  <span className="hidden max-w-[10rem] truncate sm:inline">{navName}</span>
                </RouterLink>
              ) : (
                <RouterLink to="/login" className={buttonClass({ variant: 'primary', size: 'sm' })}>
                  Sign In
                </RouterLink>
              )}

              <IconButton
                onClick={toggleTheme}
                icon={isDark ? SunIcon : MoonIcon}
                label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
                size="sm"
              />
            </div>
          </div>
        </div>
      </div>
    </nav>
  )
}

export default Navigation
