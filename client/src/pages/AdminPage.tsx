import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Copy, LogOut, Plus, Shield } from 'lucide-react'
import { api, demoMode, errorMessage, guildStorageKey } from '../api/api.ts'
import { useAuth } from '../hooks/useAuth.ts'
import { useFeedback } from '../components/ToastProvider.tsx'
import { MasterDataSettings, RolesSettings } from '../components/GuildConfiguration.tsx'
import { JoinGuildForm } from '../components/JoinGuildForm.tsx'
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Spinner, Table, Textarea } from '../components/ui/index.ts'
import type { GuildRole, MasterData } from '../types/guild.ts'
import { formatDate } from '../utils/format.ts'

interface AdminGuild {
  id: string
  name: string
  description: string
  is_active: boolean
  created_at: string
  leader: string | null
  member_count: number
  invitation_status: 'Registered' | 'Revoked' | 'Expired' | 'Pending'
  invitation_expires_at: string | null
}

interface CreatedInvitation {
  guild_id: string
  guild_name: string
  token: string
}

export default function AdminPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const { confirm, toast } = useFeedback()
  const [tab, setTab] = useState<'guilds' | 'master' | 'roles'>('guilds')
  const [guilds, setGuilds] = useState<AdminGuild[]>([])
  const [defaults, setDefaults] = useState<{ guild_roles: GuildRole[]; guild_master_data: MasterData[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', expires_days: 7 })
  const [invitation, setInvitation] = useState<CreatedInvitation | null>(null)

  const load = useCallback(async () => {
    try {
      const [guildResponse, defaultResponse] = await Promise.all([
        api.get<AdminGuild[]>('/admin/guilds'),
        api.get<{ guild_roles: GuildRole[]; guild_master_data: MasterData[] }>('/admin/defaults'),
      ])
      setGuilds(guildResponse.data)
      setDefaults(defaultResponse.data)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      await load()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    await perform(async () => {
      const { data } = await api.post<CreatedInvitation>('/admin/guilds', form)
      setCreating(false)
      setForm({ name: '', description: '', expires_days: 7 })
      setInvitation(data)
    })
  }

  async function regenerate(guild: AdminGuild) {
    if (guild.invitation_status === 'Pending' && !(await confirm({
      title: 'Regenerate leader invitation',
      message: `The previous invitation code for ${guild.name} will stop working.`,
      confirmLabel: 'Regenerate',
    }))) return
    await perform(async () => {
      const { data } = await api.post<CreatedInvitation>(`/admin/guilds/${guild.id}/invitation`, { expires_days: 7 })
      setInvitation(data)
    })
  }

  async function revoke(guild: AdminGuild) {
    if (!(await confirm({
      title: 'Revoke leader invitation',
      message: `Revoke the leader invitation for ${guild.name}?`,
      confirmLabel: 'Revoke',
      danger: true,
    }))) return
    await perform(async () => { await api.delete(`/admin/guilds/${guild.id}/invitation`) })
  }

  async function toggle(guild: AdminGuild) {
    if (guild.is_active && !(await confirm({
      title: 'Disable guild',
      message: `Members of ${guild.name} will lose access until you enable the guild again.`,
      confirmLabel: 'Disable',
      danger: true,
    }))) return
    await perform(async () => {
      await api.patch(`/admin/guilds/${guild.id}`, { is_active: !guild.is_active })
    })
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast('Copied to clipboard')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const link = invitation
    ? `${window.location.origin}/register?invite=${encodeURIComponent(invitation.token)}`
    : ''

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Shield className="text-accent" size={22} />
            <span className="font-semibold">Ragnarok: The New World</span>
            <Badge>Super Admin</Badge>
          </div>
          <div className="flex gap-2">
            {auth.account?.has_guild && (
              <Link to="/" className="inline-flex items-center rounded-full border border-border px-4 text-sm">Open my guild</Link>
            )}
            <Button variant="ghost" size="sm" onClick={() => void auth.logout().then(() => navigate('/login'))}>
              <LogOut size={15} />Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <PageHeader
          title="Platform administration"
          description="Create guilds, invite their leaders, and manage defaults for new guilds."
          actions={tab === 'guilds' && <Button onClick={() => setCreating(true)}><Plus size={16} />Add guild</Button>}
        />
        <div role="tablist" aria-label="Administration sections" className="mb-5 flex flex-wrap gap-2">
          {([
            ['guilds', 'Guilds'],
            ['master', 'Default Master Data'],
            ['roles', 'Default Roles & Access'],
          ] as const).map(([key, label]) => (
            <Button key={key} role="tab" aria-selected={tab === key}
              variant={tab === key ? 'primary' : 'secondary'} onClick={() => setTab(key)}>{label}</Button>
          ))}
        </div>

        {error && <ErrorState message={error} onRetry={() => void load()} />}
        {loading ? <Spinner label="Loading..." /> : (
          <div className="space-y-5">
            {tab === 'guilds' && (
              <>
                <Card>
                  {guilds.length ? (
                    <Table
                      rows={guilds}
                      onRowClick={(guild) => navigate(`/admin/guilds/${guild.id}`)}
                      columns={[
                        {
                          key: 'name', header: 'Guild',
                          render: (guild) => (
                            <div>
                              <Link to={`/admin/guilds/${guild.id}`} className="font-medium text-accent hover:underline">{guild.name}</Link>
                              <p className="text-xs text-muted">{formatDate(guild.created_at)}</p>
                            </div>
                          ),
                        },
                        { key: 'leader', header: 'Guild Leader', render: (guild) => guild.leader ?? '-' },
                        { key: 'members', header: 'Members', render: (guild) => guild.member_count },
                        {
                          key: 'invitation', header: 'Leader invitation',
                          render: (guild) => (
                            <Badge tone={guild.invitation_status === 'Registered' ? 'success' : guild.invitation_status === 'Pending' ? 'warning' : 'default'}>
                              {guild.invitation_status}
                            </Badge>
                          ),
                        },
                        {
                          key: 'status', header: 'Status',
                          render: (guild) => <Badge tone={guild.is_active ? 'success' : 'danger'}>{guild.is_active ? 'Active' : 'Disabled'}</Badge>,
                        },
                        {
                          key: 'actions', header: '',
                          render: (guild) => (
                            <div className="flex justify-end gap-1">
                              {!guild.leader && (
                                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void regenerate(guild)}>
                                  {guild.invitation_status === 'Pending' ? 'Regenerate code' : 'New leader code'}
                                </Button>
                              )}
                              {!guild.leader && guild.invitation_status === 'Pending' && (
                                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void revoke(guild)}>Revoke</Button>
                              )}
                              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void toggle(guild)}>
                                {guild.is_active ? 'Disable' : 'Enable'}
                              </Button>
                            </div>
                          ),
                        },
                      ]}
                    />
                  ) : <EmptyState title="No guilds yet" description="Add a guild to generate an invitation for its leader." />}
                </Card>
                {!demoMode && (
                  <Card>
                    <h2 className="mb-4 font-semibold">Join a guild with an invitation</h2>
                    <JoinGuildForm
                      requireUsername={!auth.account?.has_guild}
                      onJoined={(guildId) => {
                        localStorage.setItem(guildStorageKey, guildId)
                        void auth.refreshAccount().then(() => navigate('/'))
                      }}
                    />
                  </Card>
                )}
              </>
            )}
            {tab !== 'guilds' && (
              <p className="text-sm text-muted">Changes to these defaults apply only to newly created guilds.</p>
            )}
            {tab === 'master' && defaults && (
              <MasterDataSettings items={defaults.guild_master_data} basePath="/admin/defaults" onSaved={load} />
            )}
            {tab === 'roles' && defaults && (
              <RolesSettings roles={defaults.guild_roles} basePath="/admin/defaults" onSaved={load} />
            )}
          </div>
        )}
      </main>

      {creating && (
        <Modal title="Add guild" onClose={() => setCreating(false)}>
          <form onSubmit={create} className="space-y-4">
            <Field label="Guild name">
              <Input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Description">
              <Textarea maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label="Leader invitation expires in days">
              <Input type="number" min={1} max={30} required value={form.expires_days}
                onChange={(e) => setForm({ ...form, expires_days: Number(e.target.value) })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCreating(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>Create guild</Button>
            </div>
          </form>
        </Modal>
      )}

      {invitation && (
        <Modal title={`Invite the leader of ${invitation.guild_name}`} onClose={() => setInvitation(null)}>
          <div className="space-y-4">
            <p className="text-sm text-muted">Send this single-use code to the Guild Leader. Copy it now; the code will not be shown again.</p>
            <Field label="Invitation code">
              <div className="flex gap-2">
                <Input readOnly value={invitation.token} />
                <Button variant="secondary" size="icon" aria-label="Copy invitation code" onClick={() => void copy(invitation.token)}><Copy size={16} /></Button>
              </div>
            </Field>
            <Field label="Registration link">
              <div className="flex gap-2">
                <Input readOnly value={link} />
                <Button variant="secondary" size="icon" aria-label="Copy registration link" onClick={() => void copy(link)}><Copy size={16} /></Button>
              </div>
            </Field>
            <div className="flex justify-end"><Button onClick={() => setInvitation(null)}>Done</Button></div>
          </div>
        </Modal>
      )}
    </div>
  )
}
