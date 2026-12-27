import { useState, type FormEvent } from 'react'
import { Plus, Search, UserPlus } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { InvitationDialog } from '../components/InvitationDialog.tsx'
import { Avatar, Badge, Button, Card, Dropdown, EmptyState, Field, Input, Modal, PageHeader, Select, Table } from '../components/ui/index.ts'
import type { Member, Rank, Role } from '../types/guild.ts'

interface MemberForm {
  name: string
  username: string
  level: number
  job: string
  role: Role
  guild_rank: Rank
  is_online: boolean
  joined_at: string
  discord: string
}

export default function MembersPage() {
  const { data, me, can, run, isOnline, options, label, rankName } = useGuild()
  const { confirm } = useFeedback()
  const [search, setSearch] = useState('')
  const [job, setJob] = useState('')
  const [role, setRole] = useState('')
  const [rank, setRank] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<{ id: string | null; form: MemberForm } | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [inviting, setInviting] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const rows = data.guild_members
    .map((member) => ({
      ...member,
      character: data.characters.find((character) => character.member_id === member.id),
    }))
    .filter((row) => {
      const query = search.toLowerCase()
      return (
        (!query || row.username.toLowerCase().includes(query) || row.character?.name.toLowerCase().includes(query) || row.discord.toLowerCase().includes(query)) &&
        (!job || row.character?.job === job) &&
        (!role || row.character?.role === role) &&
        (!rank || row.guild_rank === rank) &&
        (!status || (status === 'online') === isOnline(row.id))
      )
    })
    .sort((a, b) => (a.character?.name ?? '').localeCompare(b.character?.name ?? ''))

  function manageable(member: Member) {
    return can('members') && (
      me.guild_rank === 'guild_master' ||
      member.id === me.id ||
      (member.guild_rank !== 'guild_master' &&
        (data.guild_roles.find((item) => item.key === member.guild_rank)?.level ?? 0) <
        (data.guild_roles.find((item) => item.key === me.guild_rank)?.level ?? 0))
    )
  }

  function edit(member?: Member) {
    const character = member ? data.characters.find((item) => item.member_id === member.id) : undefined
    setViewing(null)
    setEditing({
      id: member?.id ?? null,
      form: {
        name: character?.name ?? '',
        username: member?.username ?? '',
        level: character?.level ?? 1,
        job: character?.job ?? options('job')[0]?.value ?? '',
        role: character?.role ?? options('combat_role')[0]?.value ?? '',
        guild_rank: member?.guild_rank ?? 'member',
        is_online: member?.is_online ?? false,
        joined_at: member?.joined_at ?? new Date().toISOString().slice(0, 10),
        discord: member?.discord ?? '',
      },
    })
  }

  async function remove(member: Member) {
    const name = data.characters.find((item) => item.member_id === member.id)?.name ?? member.username
    if (await confirm({
      title: 'Remove member',
      message: `Remove ${name} from the guild and all raid teams?`,
      confirmLabel: 'Remove',
      danger: true,
    })) {
      try {
        await run('delete', `/members/${member.id}`, undefined, 'Member removed')
        setViewing(null)
      } catch {
        // The provider displays the error.
      }
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    const original = data.guild_members.find((member) => member.id === editing.id)
    if (original && original.guild_rank !== editing.form.guild_rank) {
      const accepted = await confirm({
        title: 'Change guild rank',
        message: `Change ${editing.form.name}'s rank to ${rankName(editing.form.guild_rank)}?`,
        confirmLabel: 'Change rank',
      })
      if (!accepted) return
    }
    setBusy(true)
    try {
      if (editing.id) await run('put', `/members/${editing.id}`, editing.form, 'Member updated')
      else await run('post', '/members', editing.form, 'Member added')
      setEditing(null)
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  function update<K extends keyof MemberForm>(key: K, value: MemberForm[K]) {
    setEditing((current) => current ? { ...current, form: { ...current.form, [key]: value } } : current)
  }

  const viewed = data.guild_members.find((member) => member.id === viewing)
  const viewedCharacter = data.characters.find((character) => character.member_id === viewing)

  return (
    <>
      <PageHeader
        title="Guild Members"
        description={`${data.guild_members.length} members in ${data.guild.name}`}
        actions={(can('members') || me.guild_rank === 'guild_master') && (
          <>
            {me.guild_rank === 'guild_master' && (
              <Button variant="secondary" onClick={() => setInviting('')}><UserPlus size={16} />Invite</Button>
            )}
            <Button onClick={() => edit()}><Plus size={16} />Add member</Button>
          </>
        )}
      />

      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute top-3 left-3 text-muted" />
            <Input aria-label="Search members" placeholder="Search name, username, Discord" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <Select aria-label="Filter by class" value={job} onChange={(event) => setJob(event.target.value)}>
            <option value="">All classes</option>
            {[...new Set(data.characters.map((character) => character.job))].sort((a, b) => label('job', a).localeCompare(label('job', b))).map((item) => <option key={item} value={item}>{label('job', item)}</option>)}
          </Select>
          <Select aria-label="Filter by role" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="">All roles</option>
            {data.guild_master_data.filter((item) => item.category === 'combat_role').sort((a, b) => a.sort_order - b.sort_order)
              .map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </Select>
          <Select aria-label="Filter by rank" value={rank} onChange={(event) => setRank(event.target.value)}>
            <option value="">All ranks</option>
            {data.guild_roles.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
          </Select>
          <Select aria-label="Filter by online status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </Select>
        </div>

        {rows.length ? (
          <Table
            rows={rows}
            columns={[
              {
                key: 'name', header: 'Character',
                render: (row) => (
                  <button type="button" onClick={() => setViewing(row.id)} className="flex items-center gap-3 text-left">
                    <Avatar name={row.character?.name ?? row.username} online={isOnline(row.id)} />
                    <span>
                      <span className="block font-medium">{row.character?.name ?? 'Unknown'}</span>
                      <span className="block text-xs text-muted">{row.username}</span>
                    </span>
                  </button>
                ),
              },
              { key: 'level', header: 'Level', render: (row) => row.character?.level ?? '-' },
              { key: 'job', header: 'Class', render: (row) => row.character ? label('job', row.character.job) : '-' },
              { key: 'role', header: 'Role', render: (row) => row.character ? label('combat_role', row.character.role) : '-' },
              { key: 'rank', header: 'Guild rank', render: (row) => rankName(row.guild_rank) },
              {
                key: 'status', header: 'Status',
                render: (row) => <Badge tone={isOnline(row.id) ? 'success' : 'default'}>{isOnline(row.id) ? 'Online' : 'Offline'}</Badge>,
              },
              { key: 'joined', header: 'Joined', render: (row) => row.joined_at },
              {
                key: 'actions', header: '',
                render: (row) => (
                  <Dropdown items={[
                    { label: 'View profile', onClick: () => setViewing(row.id) },
                    ...(manageable(row) ? [
                      { label: 'Edit', onClick: () => edit(row) },
                      ...(!row.user_id && me.guild_rank === 'guild_master' && row.guild_rank !== 'guild_master'
                        ? [{ label: 'Invite to account', onClick: () => setInviting(row.id) }] : []),
                      ...(row.guild_rank !== 'guild_master'
                        ? [{ label: 'Remove', danger: true, onClick: () => void remove(row) }] : []),
                    ] : []),
                  ]} />
                ),
              },
            ]}
          />
        ) : <EmptyState title="No members found" description="Try changing your search or filters." />}
      </Card>

      {viewed && (
        <Modal title={viewedCharacter?.name ?? viewed.username} onClose={() => setViewing(null)}>
          <div className="mb-5 flex items-center gap-3">
            <Avatar name={viewedCharacter?.name ?? viewed.username} online={isOnline(viewed.id)} />
            <div>
              <p className="font-medium">{rankName(viewed.guild_rank)}</p>
              <Badge tone={isOnline(viewed.id) ? 'success' : 'default'}>{isOnline(viewed.id) ? 'Online' : 'Offline'}</Badge>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ['Username', viewed.username],
              ['Level', viewedCharacter?.level],
                ['Class / job', viewedCharacter ? label('job', viewedCharacter.job) : undefined],
                ['Role', viewedCharacter ? label('combat_role', viewedCharacter.role) : undefined],
              ['Joined', viewed.joined_at],
              ['Discord', viewed.discord || 'Not provided'],
              ['Account', viewed.user_id ? 'Registered' : 'Not registered'],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-light text-muted">{label}</dt>
                <dd className="mt-1">{value}</dd>
              </div>
            ))}
          </dl>
          {viewedCharacter?.bio && <p className="mt-5 whitespace-pre-wrap text-sm text-muted">{viewedCharacter.bio}</p>}
          <div className="mt-5">
            <h3 className="mb-2 text-sm font-medium">Raid teams</h3>
            <div className="flex flex-wrap gap-2">
              {data.raid_teams
                .filter((team) => data.party_members.some((item) => item.raid_team_id === team.id && item.character_id === viewedCharacter?.id))
                .map((team) => <Badge key={team.id}>{team.name}</Badge>)}
            </div>
          </div>
          {manageable(viewed) && (
            <div className="mt-5 flex justify-end gap-2">
              {viewed.guild_rank !== 'guild_master' && <Button variant="danger" onClick={() => void remove(viewed)}>Remove</Button>}
              <Button onClick={() => edit(viewed)}>Edit member</Button>
            </div>
          )}
        </Modal>
      )}

      {editing && (
        <Modal title={editing.id ? 'Edit member' : 'Add member'} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Character name"><Input required maxLength={60} value={editing.form.name} onChange={(e) => update('name', e.target.value)} /></Field>
              <Field label="Account username"><Input required minLength={3} maxLength={40} pattern="[a-zA-Z0-9_.-]+" value={editing.form.username} onChange={(e) => update('username', e.target.value)} /></Field>
              <Field label="Level"><Input type="number" required min={1} max={999} value={editing.form.level} onChange={(e) => update('level', Number(e.target.value))} /></Field>
              <Field label="Class / job">
                <Select required value={editing.form.job} onChange={(e) => update('job', e.target.value)}>
                  {options('job', data.characters.find((item) => item.member_id === editing.id)?.job)
                    .map((item) => <option key={item.value} value={item.value}>{item.label}{item.is_active ? '' : ' (inactive)'}</option>)}
                </Select>
              </Field>
              <Field label="Role">
                <Select required value={editing.form.role} onChange={(e) => update('role', e.target.value as Role)}>
                  {options('combat_role', data.characters.find((item) => item.member_id === editing.id)?.role)
                    .map((item) => <option key={item.value} value={item.value}>{item.label}{item.is_active ? '' : ' (inactive)'}</option>)}
                </Select>
              </Field>
              <Field label="Guild rank">
                <Select
                  value={editing.form.guild_rank}
                  disabled={me.guild_rank !== 'guild_master' || editing.form.guild_rank === 'guild_master'}
                  onChange={(e) => update('guild_rank', e.target.value as Rank)}
                >
                  {data.guild_roles
                    .filter((item) => item.key !== 'guild_master' || editing.form.guild_rank === 'guild_master')
                    .map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
                </Select>
              </Field>
              <Field label="Online status">
                <Select value={editing.form.is_online ? 'online' : 'offline'} onChange={(e) => update('is_online', e.target.value === 'online')}>
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                </Select>
              </Field>
              <Field label="Join date"><Input type="date" required value={editing.form.joined_at} onChange={(e) => update('joined_at', e.target.value)} /></Field>
            </div>
            <Field label="Discord (optional)"><Input maxLength={100} value={editing.form.discord} onChange={(e) => update('discord', e.target.value)} /></Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save member'}</Button>
            </div>
          </form>
        </Modal>
      )}

      {inviting !== null && <InvitationDialog memberId={inviting} onClose={() => setInviting(null)} />}
    </>
  )
}
