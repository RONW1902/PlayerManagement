import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.ts'
import { GuildProvider, useGuild } from '../context/GuildProvider.tsx'
import type { Permission } from '../types/guild.ts'
import { Spinner } from './ui/Spinner.tsx'
import { ErrorState } from './ui/Feedback.tsx'
import { Button } from './ui/Button.tsx'

export function ProtectedRoute({ admin = false }: { admin?: boolean }) {
  const { authenticated, loading, sessionKey, account, accountError, refreshAccount, logout } = useAuth()
  const location = useLocation()
  const { guildId } = useParams()

  if (loading) return <Spinner label="Loading..." />
  if (!authenticated) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (accountError) {
    return (
      <div className="mx-auto max-w-lg space-y-4 p-8">
        <ErrorState message={accountError} onRetry={() => void refreshAccount()} />
        <Button variant="secondary" onClick={() => void logout()}>Return to sign in</Button>
      </div>
    )
  }
  if (!account) return <Spinner label="Loading..." />

  if (admin) {
    if (!account.is_super_admin) return <Navigate to="/" replace />
    if (guildId) {
      return (
        <GuildProvider key={`${sessionKey}:${guildId}`}>
          <Outlet />
        </GuildProvider>
      )
    }
    return <Outlet />
  }
  if (account.is_super_admin && !account.has_guild) return <Navigate to="/admin" replace />

  return (
    <GuildProvider key={sessionKey}>
      <Outlet />
    </GuildProvider>
  )
}

export function ModuleRoute({ permission }: { permission: Permission }) {
  const { can } = useGuild()
  if (!can(permission)) {
    return <ErrorState message="Your guild rank does not allow access to this page." />
  }
  return <Outlet />
}
