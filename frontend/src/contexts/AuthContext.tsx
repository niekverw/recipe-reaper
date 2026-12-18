import { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react'
import { User, Household, LoginData, RegisterData, CreateHouseholdData, JoinHouseholdData } from '../types/user'

interface AuthContextType {
  user: User | null
  household: Household | null
  isLoading: boolean
  login: (data: LoginData) => Promise<void>
  register: (data: RegisterData) => Promise<void>
  logout: () => Promise<void>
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
      const data = await response.json()

      if (data.authenticated && data.user) {
        setUser(data.user)
        await loadHousehold()
      }
    } catch (error) {
      console.error('Failed to check auth status:', error)
    } finally {
      setIsLoading(false)
    }
  }, [loadHousehold])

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

    setUser(data.user)
    await loadHousehold()
  }, [loadHousehold])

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

    setUser(data.user)
    setHousehold(null) // New users don't have households
  }, [])

  const logout = useCallback(async () => {
    const response = await fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      credentials: 'include'
    })

    if (response.ok) {
      setUser(null)
      setHousehold(null)
    } else {
      throw new Error('Logout failed')
    }
  }, [])

  const refreshUser = useCallback(async () => {
    await checkAuthStatus()
  }, [checkAuthStatus])

  // Check authentication status on mount
  useEffect(() => {
    checkAuthStatus()
  }, [checkAuthStatus])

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
    login,
    register,
    logout,
    createHousehold,
    joinHousehold,
    leaveHousehold,
    refreshUser
  }), [user, household, isLoading, login, register, logout, createHousehold, joinHousehold, leaveHousehold, refreshUser])

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}