import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, ReactNode } from 'react'
import { User, Household, LoginData, RegisterData, CreateHouseholdData, JoinHouseholdData } from '../types/user'
import { ensureOwner, expireSession, getOwner, wipeAll } from '../offline/db'
import { NetworkError, isNetworkError } from '../offline/errors'
import * as outbox from '../offline/outbox'
import { activate as activateShoppingList } from '../offline/shoppingListStore'
import { queryClient } from '../query/client'
import { usersApi } from '../services/usersApi'
import { useConfirm } from '../components/ui/ConfirmDialog'

interface AuthContextType {
  user: User | null
  household: Household | null
  isLoading: boolean
  /** false only when the server has no Google sign-in configured */
  googleEnabled?: boolean
  login: (data: LoginData) => Promise<void>
  register: (data: RegisterData) => Promise<void>
  logout: () => Promise<void>
  /** Permanently deletes the account; `currentPassword` only for accounts with a password. */
  deleteAccount: (confirmUsername: string, currentPassword?: string) => Promise<void>
  createHousehold: (data: CreateHouseholdData) => Promise<void>
  joinHousehold: (data: JoinHouseholdData) => Promise<void>
  leaveHousehold: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

interface AuthProviderProps {
  children: ReactNode
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null)
  const [household, setHousehold] = useState<Household | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [googleEnabled, setGoogleEnabled] = useState(true)
  const confirm = useConfirm()
  // true while `user` is a minimal user rebuilt from the persisted owner because the server was unreachable
  const offlineSession = useRef(false)

  // Make sure persisted offline data belongs to this user; handle user switch / household change.
  const syncOwner = useCallback(async (u: User) => {
    const result = await ensureOwner({
      id: u.id, householdId: u.householdId ?? null, email: u.email, username: u.username, displayName: u.displayName,
    })
    if (result.wiped) queryClient.clear()
    if (result.householdChanged) {
      // Friends, friend code, feed and lists belong to the old household: drop and reload what is on screen
      void queryClient.resetQueries()
      const prev = result.previousHouseholdId ?? null
      const count = await outbox.getStoredOpCount(u.id, prev)
      const ok = count === 0 || await confirm({
        title: `${count} unsynced change${count === 1 ? '' : 's'} will be discarded`,
        description: 'They were made in your previous household and cannot be synced to the new one.',
        confirmLabel: 'Discard',
        tone: 'danger',
      })
      if (ok) await outbox.discardStored(u.id, prev)
    }
  }, [confirm])

  const loadHousehold = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/households/current`, {
        credentials: 'include'
      })
      if (response.ok) {
        const data = await response.json()
        setHousehold(data.household)
      }
    } catch (error) {
      console.error('Failed to load household:', error)
    }
  }, [])

  const checkAuthStatus = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/status`, {
        credentials: 'include'
      })
      // 5xx / gateway HTML (e.g. Cloudflare 502 during a restart) says nothing about the session:
      // handle it like being offline instead of logging the user out.
      if (!response.ok) throw new NetworkError(`Auth status unavailable (${response.status})`)
      let data: { authenticated?: boolean; user?: User; googleEnabled?: boolean }
      try {
        data = await response.json()
      } catch (e) {
        throw new NetworkError('Auth status response was not JSON', { cause: e })
      }

      setGoogleEnabled(data.googleEnabled !== false)

      if (data.authenticated && data.user) {
        offlineSession.current = false
        await syncOwner(data.user)
        setUser(data.user)
        outbox.resume()
        await loadHousehold()
      } else {
        // Explicit authenticated:false (2xx JSON): the session is gone.
        if (offlineSession.current) {
          offlineSession.current = false
          setUser(null)
        }
        await expireSession()
        if (!(await getOwner())) queryClient.clear()
      }
    } catch (error) {
      if (error instanceof TypeError || isNetworkError(error)) {
        // Server unreachable (offline): keep the persisted user so cached data stays usable.
        // authenticated:false / 401 responses are NOT network errors and do not reach this branch.
        const owner = await getOwner()
        if (owner && !owner.sessionExpired) {
          offlineSession.current = true
          setUser({
            id: owner.userId,
            email: owner.email ?? null,
            displayName: owner.displayName ?? '',
            username: owner.username ?? '',
            householdId: owner.householdId ?? undefined,
            createdAt: '',
            updatedAt: '',
          })
        }
      } else {
        console.error('Failed to check auth status:', error)
      }
    } finally {
      setIsLoading(false)
    }
  }, [loadHousehold, syncOwner])

  const login = useCallback(async (loginData: LoginData) => {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify(loginData)
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error?.message || 'Login failed')
    }

    offlineSession.current = false
    await syncOwner(data.user)
    setUser(data.user)
    outbox.resume()
    await loadHousehold()
  }, [loadHousehold, syncOwner])

  const register = useCallback(async (registerData: RegisterData) => {
    const response = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify(registerData)
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error?.message || 'Registration failed')
    }

    offlineSession.current = false
    await syncOwner(data.user)
    setUser(data.user)
    setHousehold(null) // New users don't have households
  }, [syncOwner])

  // Forget the user and everything cached for them on this device (shared by logout and account deletion)
  const endLocalSession = useCallback(async () => {
    offlineSession.current = false
    setUser(null)
    setHousehold(null)
    await wipeAll()
    queryClient.clear()
  }, [])

  const logout = useCallback(async () => {
    // Last chance to sync queued changes before the session (and local data) goes away
    await outbox.drain()
    const unsynced = outbox.getUnsyncedCount()
    if (unsynced > 0) {
      const ok = await confirm({
        title: `${unsynced} unsynced change${unsynced === 1 ? '' : 's'} will be lost`,
        description: 'These changes could not be sent to the server yet. Log out anyway?',
        confirmLabel: 'Log out anyway',
        tone: 'danger',
      })
      if (!ok) return
    }

    const response = await fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      credentials: 'include'
    })

    if (response.ok) {
      await endLocalSession()
    } else {
      throw new Error('Logout failed')
    }
  }, [confirm, endLocalSession])

  const deleteAccount = useCallback(async (confirmUsername: string, currentPassword?: string) => {
    await usersApi.deleteAccount(confirmUsername, currentPassword)
    await endLocalSession()
  }, [endLocalSession])

  const refreshUser = useCallback(async () => {
    await checkAuthStatus()
  }, [checkAuthStatus])

  // Check authentication status on mount
  useEffect(() => {
    checkAuthStatus()
  }, [checkAuthStatus])

  // Re-validate the session once connectivity returns after an offline start
  useEffect(() => {
    const onOnline = () => { if (offlineSession.current) void checkAuthStatus() }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [checkAuthStatus])

  // Load the persisted shopping list / outbox for the current user+household and start syncing
  const userId = user?.id
  const userHouseholdId = user?.householdId ?? null
  useEffect(() => {
    if (!userId) return
    void activateShoppingList(userId, userHouseholdId)
  }, [userId, userHouseholdId])

  const createHousehold = useCallback(async (householdData: CreateHouseholdData) => {
    const response = await fetch(`${API_BASE_URL}/households`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify(householdData)
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error?.message || 'Failed to create household')
    }

    setHousehold(data.household)
    await refreshUser() // Refresh user to get updated household info
  }, [refreshUser])

  const joinHousehold = useCallback(async (joinData: JoinHouseholdData) => {
    const response = await fetch(`${API_BASE_URL}/households/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify(joinData)
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error?.message || 'Failed to join household')
    }

    setHousehold(data.household)
    await refreshUser() // Refresh user to get updated household info
  }, [refreshUser])

  const leaveHousehold = useCallback(async () => {
    const response = await fetch(`${API_BASE_URL}/households/leave`, {
      method: 'POST',
      credentials: 'include'
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error?.message || 'Failed to leave household')
    }

    setHousehold(null)
    await refreshUser() // Refresh user to get updated info
  }, [refreshUser])

  const value = useMemo(() => ({
    user,
    household,
    isLoading,
    googleEnabled,
    login,
    register,
    logout,
    deleteAccount,
    createHousehold,
    joinHousehold,
    leaveHousehold,
    refreshUser
  }), [user, household, isLoading, googleEnabled, login, register, logout, deleteAccount, createHousehold, joinHousehold, leaveHousehold, refreshUser])

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}