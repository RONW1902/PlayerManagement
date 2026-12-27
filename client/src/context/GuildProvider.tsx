import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, demoMode, errorMessage, guildStorageKey, supabase } from '../api/api.ts'
import type { GuildData, MasterCategory, MasterData, Permission } from '../types/guild.ts'
import { useFeedback } from '../components/ToastProvider.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { ErrorState } from '../components/ui/Feedback.tsx'
import { Spinner } from '../components/ui/Spinner.tsx'
import { Button } from '../components/ui/Button.tsx'

interface GuildContextValue {
  data: GuildData
  me: GuildData['guild_members'][number]
  can: (permission: Permission) => boolean
  options: (category: MasterCategory, current?: string) => MasterData[]
  label: (category: MasterCategory, value: string | null | undefined) => string
  rankName: (rank: string) => string
  refresh: () => Promise<void>
  run: <T = unknown>(
    method: 'post' | 'put' | 'patch' | 'delete',
    url: string,
    body?: unknown,
    success?: string,
  ) => Promise<T>
  memberName: (id: string | null | undefined) => string
  isOnline: (memberId: string) => boolean
  switchGuild: (id: string) => void
  path: (to: string) => string
}

const Context = createContext<GuildContextValue | null>(null)

export function GuildProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<GuildData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [online, setOnline] = useState<Set<string> | null>(null)
  const [guildVersion, setGuildVersion] = useState(0)
  const requestId = useRef(0)
  const { toast } = useFeedback()
  const { logout } = useAuth()
  const { guildId: adminGuildId } = useParams()
  const navigate = useNavigate()

  const refresh = useCallback(async () => {
    const current = ++requestId.current
    try {
      const response = await api.get<GuildData>(adminGuildId ? `/admin/guilds/${adminGuildId}/data` : '/data')
      if (current === requestId.current) {
        setData(response.data)
        setError(null)
      }
    } catch (err) {
      if (current === requestId.current) setError(errorMessage(err))
    }
  }, [adminGuildId])

  useEffect(() => {
    void refresh()
  }, [refresh, guildVersion])

  const guildId = data?.guild.id
  const memberId = data?.current_member_id

  useEffect(() => {
    if (!guildId || !memberId) return
    let timer: number | undefined
    const schedule = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void refresh(), 250)
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, demoMode ? 15000 : 60000)

    let cleanup = () => {}
    if (!demoMode && supabase && !adminGuildId) {
      const client = supabase
      const channel = client
        .channel(`guild:${guildId}`, { config: { private: true, presence: { key: memberId } } })
        .on('presence', { event: 'sync' }, () => {
          setOnline(new Set(Object.keys(channel.presenceState())))
        })
        .on('postgres_changes', {
          event: '*', schema: 'public', table: 'guilds', filter: `id=eq.${guildId}`,
        }, schedule)
        .on('postgres_changes', {
          event: '*', schema: 'public', table: 'suggestions', filter: `guild_id=eq.${guildId}`,
        }, schedule)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') void channel.track({ member_id: memberId })
        })
      cleanup = () => {
        void client.removeChannel(channel)
        setOnline(null)
      }
    }
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(timer)
      cleanup()
    }
  }, [guildId, memberId, refresh, adminGuildId])

  const run = useCallback<GuildContextValue['run']>(async (method, url, body, success) => {
    try {
      if (adminGuildId) throw new Error('This guild view is read-only')
      const response = await api.request({ method, url, data: body })
      await refresh()
      if (success) toast(success)
      return response.data
    } catch (err) {
      toast(errorMessage(err), 'error')
      throw err
    }
  }, [refresh, toast, adminGuildId])

  if (!data) {
    if (error) {
      return (
        <div className="mx-auto max-w-lg space-y-4 p-8">
          <ErrorState message={error} onRetry={() => void refresh()} />
          {adminGuildId ? (
            <Link to="/admin" className="text-sm text-accent hover:underline">Back to administration</Link>
          ) : <Button
            variant="secondary"
            onClick={() => {
              localStorage.removeItem(guildStorageKey)
              void logout()
            }}
          >
            Return to sign in
          </Button>}
        </div>
      )
    }
    return <Spinner label="Loading guild..." />
  }

  const me: GuildData['guild_members'][number] | undefined = adminGuildId
    ? {
        id: 'super-admin',
        guild_id: data.guild.id,
        created_at: data.guild.created_at,
        user_id: null,
        username: 'Super Admin',
        guild_rank: 'super_admin',
        discord: '',
        is_online: false,
        joined_at: data.guild.created_at,
      }
    : data.guild_members.find((member) => member.id === data.current_member_id)
  if (!me) return <ErrorState message="Your guild membership could not be loaded." />

  const value: GuildContextValue = {
    data,
    me,
    can: (permission) => data.current_permissions?.includes(permission) ?? false,
    options: (category, current) => (data.guild_master_data ?? [])
      .filter((item) => item.category === category && (item.is_active || item.value === current))
      .sort((a, b) => a.sort_order - b.sort_order),
    label: (category, value) => {
      if (!value) return ''
      return data.guild_master_data?.find((item) => item.category === category && item.value === value)?.label ?? value
    },
    rankName: (rank) => data.guild_roles?.find((item) => item.key === rank)?.name ?? rank,
    refresh,
    run,
    memberName: (id) => {
      if (!id) return 'Former member'
      return data.characters.find((character) => character.member_id === id)?.name
        ?? data.guild_members.find((member) => member.id === id)?.username
        ?? 'Former member'
    },
    isOnline: (id) => {
      if (!demoMode && online) return online.has(id)
      return Boolean(data.guild_members.find((member) => member.id === id)?.is_online)
    },
    path: (to) => adminGuildId ? `/admin/guilds/${adminGuildId}${to === '/' ? '' : to}` : to,
    switchGuild: (id) => {
      if (adminGuildId) {
        navigate(`/admin/guilds/${id}`)
        return
      }
      localStorage.setItem(guildStorageKey, id)
      setData(null)
      setGuildVersion((version) => version + 1)
    },
  }

  return (
    <Context.Provider value={value}>
      {error && (
        <div className="fixed top-3 right-3 left-3 z-50 md:left-auto md:w-96">
          <ErrorState message={error} onRetry={() => void refresh()} />
        </div>
      )}
      {children}
    </Context.Provider>
  )
}

export function useGuild() {
  const context = useContext(Context)
  if (!context) throw new Error('useGuild must be used within GuildProvider')
  return context
}
