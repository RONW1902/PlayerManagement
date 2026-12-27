import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Shield, Sun, X } from 'lucide-react'
import { navItems } from './navItems.ts'
import { useGuild } from '../../context/GuildProvider.tsx'
import { useAuth } from '../../hooks/useAuth.ts'
import { useTheme } from '../../hooks/useTheme.ts'
import { Avatar } from '../ui/Avatar.tsx'
import { Button } from '../ui/Button.tsx'
import { Select } from '../ui/Select.tsx'
import type { Rank } from '../../types/guild.ts'
import { demoMode, errorMessage } from '../../api/api.ts'
import { useFeedback } from '../ToastProvider.tsx'

export function AppLayout() {
  const { data, me, can, memberName, isOnline, switchGuild, rankName, path } = useGuild()
  const adminView = Boolean(data.admin_view)
  const { logout, demoLogin, account } = useAuth()
  const navigate = useNavigate()
  const { theme, toggle } = useTheme()
  const { toast } = useFeedback()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('ragnarok-sidebar') === 'collapsed')
  const [mobileOpen, setMobileOpen] = useState(false)

  function toggleCollapsed() {
    setCollapsed((value) => {
      localStorage.setItem('ragnarok-sidebar', value ? 'expanded' : 'collapsed')
      return !value
    })
  }

  const compact = collapsed ? 'lg:hidden' : ''

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2 font-semibold">
          <Shield size={20} className="text-accent" />
          {data.guild.name}
        </div>
        <Button variant="ghost" size="icon" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
          <Menu size={20} />
        </Button>
      </header>

      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-border bg-[var(--sidebar)] transition-all duration-200 lg:translate-x-0 ${
          collapsed ? 'lg:w-20' : 'lg:w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className={`flex items-center gap-3 px-4 py-5 ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#227a68] to-[#2fbf8a] text-white">
            <Shield size={21} />
          </div>
          <div className={`min-w-0 flex-1 ${compact}`}>
            <p className="truncate font-semibold">{data.guild.name}</p>
            <p className="text-xs font-light text-muted">Ragnarok: The New World</p>
          </div>
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Close navigation" onClick={() => setMobileOpen(false)}>
            <X size={18} />
          </Button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {navItems.filter((item) => (!item.permission || can(item.permission)) && !(adminView && item.to === '/profile')).map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={path(to)}
              end={to === '/'}
              title={collapsed ? label : undefined}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition duration-200 ${
                  collapsed ? 'lg:justify-center' : ''
                } ${isActive ? 'bg-accent/12 font-medium text-accent' : 'font-light text-muted hover:bg-secondary/20 hover:text-foreground'}`
              }
            >
              <Icon size={18} className="shrink-0" />
              <span className={compact}>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="space-y-3 border-t border-border p-3">
          {account?.is_super_admin && (
            <NavLink to="/admin" className="block px-2 text-sm text-accent">Super Admin</NavLink>
          )}
          {demoMode && !adminView && (
            <Button variant="ghost" size="sm" className="w-full"
              onClick={() => void demoLogin('super_admin').then(() => navigate('/admin')).catch((error) => toast(errorMessage(error), 'error'))}>
              Preview Super Admin
            </Button>
          )}
          {data.guilds.length > 1 && !collapsed && (
            <Select aria-label="Switch guild" value={data.guild.id} onChange={(event) => switchGuild(event.target.value)}>
              {data.guilds.map((guild) => <option key={guild.id} value={guild.id}>{guild.name}</option>)}
            </Select>
          )}
          {demoMode && !adminView && (
            <Select
              aria-label="Preview guild rank"
              value={me.guild_rank}
              className={collapsed ? 'lg:px-1 lg:text-xs' : ''}
              onChange={(event) => {
                void demoLogin(event.target.value as Rank).catch((error) => toast(errorMessage(error), 'error'))
              }}
            >
                      {data.guild_roles.map((role) => (
                        <option key={role.key} value={role.key}>{role.name}</option>
                      ))}
            </Select>
          )}
          <div className={`flex items-center gap-2 ${collapsed ? 'lg:justify-center' : ''}`}>
            <Avatar name={adminView ? 'Super Admin' : memberName(me.id)} online={!adminView && isOnline(me.id)} />
            <div className={`min-w-0 ${compact}`}>
              <p className="truncate text-sm font-medium">{adminView ? 'Super Admin' : memberName(me.id)}</p>
              <p className="text-xs font-light text-muted">{adminView ? 'Read-only view' : rankName(me.guild_rank)}</p>
            </div>
          </div>
          <div className={`flex items-center justify-between gap-1 ${collapsed ? 'lg:flex-col' : ''}`}>
            <Button variant="ghost" size="sm" onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              <span className={compact}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
            </Button>
            <div className={`flex gap-1 ${collapsed ? 'lg:flex-col' : ''}`}>
              <Button
                variant="ghost"
                size="icon"
                className="hidden lg:inline-flex"
                onClick={toggleCollapsed}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Sign out"
                onClick={() => void logout().catch((error) => toast(errorMessage(error), 'error'))}
              >
                <LogOut size={17} />
              </Button>
            </div>
          </div>
        </div>
      </aside>

      <main className={`min-w-0 p-4 transition-all duration-200 md:p-6 xl:p-8 ${collapsed ? 'lg:ml-20' : 'lg:ml-64'}`}>
        <div className="mx-auto max-w-[1600px]">
          {adminView && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm">
              <p>
                <Shield size={15} className="mr-2 inline text-accent" />
                Viewing <span className="font-semibold">{data.guild.name}</span> as Super Admin (read-only)
                {data.guild.is_active === false && <span className="ml-2 text-muted">· Disabled guild</span>}
              </p>
              <NavLink to="/admin" className="text-accent hover:underline">Back to administration</NavLink>
            </div>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  )
}
