import { useState, type FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { InvitationDialog } from '../components/InvitationDialog.tsx'
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, Table, Textarea } from '../components/ui/index.ts'
import { demoMode } from '../api/api.ts'
import type { Rank } from '../types/guild.ts'
import { JoinGuildForm } from '../components/JoinGuildForm.tsx'
import { formatDate } from '../utils/format.ts'
import { MasterDataSettings, RolesSettings } from '../components/GuildConfiguration.tsx'

export default function SettingsPage() {
  const { data, can, run, refresh, memberName, switchGuild, rankName } = useGuild()
  const [tab, setTab] = useState<'general' | 'master' | 'roles'>('general')
  const { confirm } = useFeedback()
  const [guild, setGuild] = useState({ name: data.guild.name, description: data.guild.description })
  const [inviting, setInviting] = useState(false)
  const [busy, setBusy] = useState(false)

  async function saveGuild(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await run('put', '/guild', guild, 'Guild settings saved')
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function changeRank(memberId: string, rank: Rank) {
    const member = data.guild_members.find((item) => item.id === memberId)
    const character = data.characters.find((item) => item.member_id === memberId)
    if (!member || !character) return
    if (!(await confirm({
      title: 'Change guild rank',
      message: `Change ${character.name}'s rank to ${rankName(rank)}?`,
      confirmLabel: 'Change rank',
    }))) return
    await run('put', `/members/${member.id}`, {
      name: character.name,
      username: member.username,
      level: character.level,
      job: character.job,
      role: character.role,
      guild_rank: rank,
      is_online: member.is_online,
      joined_at: member.joined_at,
      discord: member.discord,
    }, 'Guild rank updated').catch(() => undefined)
  }

  async function revoke(id: string) {
    if (await confirm({ title: 'Revoke invitation', message: 'This invitation will no longer be valid.', confirmLabel: 'Revoke', danger: true })) {
      await run('delete', `/invitations/${id}`, undefined, 'Invitation revoked').catch(() => undefined)
    }
  }

  return (
    <>
      <PageHeader title="Settings" description="Manage guild details, invitations, master data, and roles." />
      {can('settings') && (
        <div role="tablist" aria-label="Settings sections" className="mb-5 flex flex-wrap gap-2">
          {([
            ['general', 'General'],
            ['master', 'Master Data'],
            ['roles', 'Roles & Access'],
          ] as const).map(([key, label]) => (
            <Button key={key} role="tab" aria-selected={tab === key}
              variant={tab === key ? 'primary' : 'secondary'} onClick={() => setTab(key)}>{label}</Button>
          ))}
        </div>
      )}
      {can('settings') && tab === 'master' && (
        <MasterDataSettings items={data.guild_master_data} basePath="/settings" onSaved={refresh} readOnly={data.admin_view} />
      )}
      {can('settings') && tab === 'roles' && (
        <RolesSettings roles={data.guild_roles} basePath="/settings" onSaved={refresh} readOnly={data.admin_view} />
      )}
      <div className="space-y-5" hidden={can('settings') && tab !== 'general'}>
        {can('settings') && !data.admin_view ? (
          <Card>
            <h2 className="mb-4 font-semibold">Guild details</h2>
            <form onSubmit={saveGuild} className="max-w-2xl space-y-4">
              <Field label="Guild name"><Input required maxLength={100} value={guild.name} onChange={(e) => setGuild({ ...guild, name: e.target.value })} /></Field>
              <Field label="Description"><Textarea maxLength={2000} value={guild.description} onChange={(e) => setGuild({ ...guild, description: e.target.value })} /></Field>
              <Button type="submit" disabled={busy}>Save settings</Button>
            </form>
          </Card>
        ) : (
          <Card>
            <h2 className="font-semibold">{data.guild.name}</h2>
            <p className="mt-2 text-sm text-muted">{data.guild.description}</p>
            {!data.admin_view && <p className="mt-3 text-xs text-muted">Only the Guild Master can change guild settings.</p>}
          </Card>
        )}

        {can('settings') && (
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">Invitations</h2>
              {!data.admin_view && <Button size="sm" onClick={() => setInviting(true)}><UserPlus size={15} />Create invitation</Button>}
            </div>
            {data.invitations.length ? (
              <Table
                rows={data.invitations}
                columns={[
                  { key: 'member', header: 'Member', render: (item) => item.member_id ? memberName(item.member_id) : 'New member' },
                  { key: 'rank', header: 'Rank', render: (item) => rankName(item.guild_rank) },
                  { key: 'expires', header: 'Expires', render: (item) => formatDate(item.expires_at) },
                  {
                    key: 'status', header: 'Status',
                    render: (item) => item.used_at
                      ? <Badge tone="success">Used</Badge>
                      : new Date(item.expires_at) < new Date() ? <Badge>Expired</Badge> : <Badge tone="warning">Pending</Badge>,
                  },
                  {
                    key: 'actions', header: '',
                    render: (item) => !item.used_at && !data.admin_view && <Button size="sm" variant="ghost" onClick={() => void revoke(item.id)}>Revoke</Button>,
                  },
                ]}
              />
            ) : <EmptyState title="No invitations yet" />}
          </Card>
        )}

        {can('settings') && (
          <Card>
            <h2 className="mb-4 font-semibold">Guild ranks</h2>
            <Table
              rows={data.guild_members}
              columns={[
                { key: 'name', header: 'Member', render: (member) => memberName(member.id) },
                {
                  key: 'rank', header: 'Rank',
                  render: (member) => (
                    <Select
                      aria-label={`Rank for ${memberName(member.id)}`}
                      className="!w-auto"
                      value={member.guild_rank}
                      disabled={data.admin_view || member.guild_rank === 'guild_master'}
                      onChange={(e) => void changeRank(member.id, e.target.value as Rank)}
                    >
                      {data.guild_roles
                        .filter((role) => role.key !== 'guild_master' || member.guild_rank === 'guild_master')
                        .map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
                    </Select>
                  ),
                },
              ]}
            />
          </Card>
        )}

        {!demoMode && !data.admin_view && (
          <Card>
            <h2 className="mb-2 font-semibold">Join another guild</h2>
            <p className="mb-4 text-sm text-muted">Enter an invitation code.</p>
            <JoinGuildForm onJoined={switchGuild} />
          </Card>
        )}
      </div>
      {inviting && <InvitationDialog onClose={() => setInviting(false)} />}
    </>
  )
}
