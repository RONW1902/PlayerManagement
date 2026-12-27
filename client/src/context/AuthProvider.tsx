import { createContext, useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, demoMode, demoStorageKey, errorMessage, guildStorageKey, supabase } from '../api/api.ts'
import type { Rank } from '../types/guild.ts'

interface Account {
  is_super_admin: boolean
  has_guild: boolean
}

interface AuthContextValue {
  authenticated: boolean
  loading: boolean
  account: Account | null
  accountError: string | null
  setupError: string | null
  sessionKey: string
  refreshAccount: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  demoLogin: (rank: Rank, guildId?: string) => Promise<void>
  acceptDemoToken: (token: string) => void
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authenticated, setAuthenticated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [setupError, setSetupError] = useState<string | null>(null)
  const [sessionKey, setSessionKey] = useState('')
  const [account, setAccount] = useState<Account | null>(null)
  const [accountError, setAccountError] = useState<string | null>(null)

  const refreshAccount = useCallback(async () => {
    try {
      const { data } = await api.get<Account>('/auth/me')
      setAccount(data)
      setAccountError(null)
    } catch (error) {
      setAccountError(errorMessage(error))
    }
  }, [])

  useEffect(() => {
    let active = true

    async function initialize() {
      try {
        const { data } = await api.get<{ demo: boolean; configured: boolean }>('/config')
        if (!active) return
        if (!data.configured) {
          setSetupError('Supabase is not connected yet. Configure the server and client environment variables, or enable local demo mode.')
        } else if (data.demo !== demoMode) {
          setSetupError('The client and server demo settings do not match. Enable or disable demo mode for both.')
        } else if (demoMode) {
          setAuthenticated(Boolean(sessionStorage.getItem(demoStorageKey)))
        } else if (supabase) {
          const { data: session } = await supabase.auth.getSession()
          if (active) setAuthenticated(Boolean(session.session))
        } else {
          setSetupError('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the client environment to connect Supabase.')
        }
      } catch (error) {
        if (active) setSetupError(errorMessage(error))
      } finally {
        if (active) setLoading(false)
      }
    }

    void initialize()
    const subscription = supabase?.auth.onAuthStateChange((_event, session) => {
      if (active) setAuthenticated(Boolean(session))
    })
    return () => {
      active = false
      subscription?.data.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let active = true
    setAccount(null)
    setAccountError(null)
    if (authenticated) {
      api.get<Account>('/auth/me')
        .then(({ data }) => { if (active) setAccount(data) })
        .catch((error: unknown) => { if (active) setAccountError(errorMessage(error)) })
    }
    return () => { active = false }
  }, [authenticated, sessionKey])

  const login = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase is not configured')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    setAuthenticated(true)
  }, [])

  const acceptDemoToken = useCallback((token: string) => {
    sessionStorage.setItem(demoStorageKey, token)
    setSessionKey(token)
    setAuthenticated(true)
  }, [])

  const demoLogin = useCallback(async (rank: Rank, guildId?: string) => {
    const { data } = await api.post<{ token: string }>('/auth/demo', {
      guild_rank: rank,
      ...(guildId ? { guild_id: guildId } : {}),
    })
    const previous = sessionStorage.getItem(demoStorageKey)
    if (previous) {
      await api.post('/auth/demo/logout').catch(() => undefined)
    }
    acceptDemoToken(data.token)
  }, [acceptDemoToken])

  const logout = useCallback(async () => {
    if (demoMode) {
      await api.post('/auth/demo/logout').catch(() => undefined)
      sessionStorage.removeItem(demoStorageKey)
    } else if (supabase) {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    }
    localStorage.removeItem(guildStorageKey)
    setAuthenticated(false)
  }, [])

  return (
    <AuthContext.Provider value={{
      authenticated, loading, account, accountError, setupError, sessionKey,
      refreshAccount, login, demoLogin, acceptDemoToken, logout,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
