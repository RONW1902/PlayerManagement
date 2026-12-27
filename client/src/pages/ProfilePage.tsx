import { useState, type FormEvent } from 'react'
import { useGuild } from '../context/GuildProvider.tsx'
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, Textarea } from '../components/ui/index.ts'
import type { Character, Role } from '../types/guild.ts'

export default function ProfilePage() {
  const { data, me } = useGuild()
  const character = data.characters.find((item) => item.member_id === me.id)
  if (!character) return <EmptyState title="Character not found" />
  return <ProfileForm key={character.id} character={character} />
}

function ProfileForm({ character }: { character: Character }) {
  const { me, run, options, rankName } = useGuild()
  const [form, setForm] = useState({
    name: character.name,
    level: character.level,
    job: character.job,
    role: character.role,
    bio: character.bio,
    discord: me.discord,
  })
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await run('put', '/profile', form, 'Profile saved')
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="My Profile" description="Manage your character information." />
      <div className="grid items-start gap-5 lg:grid-cols-[280px_1fr]">
        <Card className="flex flex-col items-center text-center">
          <Avatar name={character.name} />
          <h2 className="mt-3 text-lg font-semibold">{character.name}</h2>
          <p className="mb-3 text-sm text-muted">{me.username}</p>
          <Badge tone="success">{rankName(me.guild_rank)}</Badge>
        </Card>
        <Card>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Character name"><Input required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Level"><Input type="number" required min={1} max={999} value={form.level} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })} /></Field>
              <Field label="Class / job">
                <Select required value={form.job} onChange={(e) => setForm({ ...form, job: e.target.value })}>
                  {options('job', character.job).map((job) => (
                    <option key={job.value} value={job.value}>{job.label}{job.is_active ? '' : ' (inactive)'}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Role">
                <Select required value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                  {options('combat_role', character.role).map((role) => (
                    <option key={role.value} value={role.value}>{role.label}{role.is_active ? '' : ' (inactive)'}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Discord (optional)"><Input maxLength={100} value={form.discord} onChange={(e) => setForm({ ...form, discord: e.target.value })} /></Field>
            <Field label="Bio"><Textarea rows={4} maxLength={1000} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></Field>
            <div className="flex justify-end"><Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save profile'}</Button></div>
          </form>
        </Card>
      </div>
    </>
  )
}
