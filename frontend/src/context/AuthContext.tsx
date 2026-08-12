import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import * as api from '@/lib/api'
import type { AuthUser } from '@/lib/api'

const TOKEN_STORAGE_KEY = 'flowsync_token'

interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  login: (input: { email: string; password: string }) => Promise<void>
  signup: (input: {
    fullName: string | null
    email: string
    password: string
    passwordConfirmation: string
  }) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY),
  )
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) {
      setLoading(false)
      return
    }

    api
      .getProfile(token)
      .then((res) => setUser(res.data))
      .catch(() => {
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        setToken(null)
        setUser(null)
      })
      .finally(() => setLoading(false))
  }, [token])

  function persistSession(nextToken: string, nextUser: AuthUser) {
    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken)
    setToken(nextToken)
    setUser(nextUser)
  }

  async function login(input: { email: string; password: string }) {
    const res = await api.login(input)
    persistSession(res.data.token, res.data.user)
  }

  async function signup(input: {
    fullName: string | null
    email: string
    password: string
    passwordConfirmation: string
  }) {
    const res = await api.signup(input)
    persistSession(res.data.token, res.data.user)
  }

  async function logout() {
    if (token) {
      await api.logout(token).catch(() => {})
    }
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    setToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
