import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api/api.ts'
import type { MasterOption } from '../types/guild.ts'
import { useFeedback } from './ToastProvider.tsx'
import { Button, Field, Input, Select } from './ui/index.ts'

interface JoinInfo {
  guild_name: string
  guild_rank_name: string
  member: unknown
  jobs: MasterOption[]
  roles: MasterOption[]
}

export function JoinGuildForm({
  onJoined,
  initialInvitation = '',
  requireUsername = false,
}: {
  onJoined: (guildId: string) => void
  initialInvitation?: string
  requireUsername?: boolean
}) {
  const { toast } = useFeedback()
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState<JoinInfo | null>(null)
  const [username, setUsername] = useState('')
  const [join, setJoin] = useState({ invitation: initialInvitation, name: '', level: 1, job: '', role: '' })

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      if (!info) {
        const { data } = await api.post<JoinInfo>('/auth/invitation', { invitation: join.invitation })
        setInfo(data)
        setJoin({ ...join, job: data.jobs[0]?.value ?? '', role: data.roles[0]?.value ?? '' })
        return
      }
      const response = await api.post<{ guild_id: string }>('/auth/join', {
        invitation: join.invitation,
        ...(requireUsername ? { username } : {}),
        ...(info.member ? {} : {
          character: { name: join.name, level: join.level, job: join.job, role: join.role },
        }),
      })
      toast('Joined guild')
      onJoined(response.data.guild_id)
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-4">
      <Field label="Invitation code">
        <Input required value={join.invitation} onChange={(event) => {
          setJoin({ ...join, invitation: event.target.value })
          setInfo(null)
        }} />
      </Field>
      {info && <p className="text-sm">Joining <strong>{info.guild_name}</strong> as {info.guild_rank_name}.</p>}
      {info && requireUsername && (
        <Field label="Account username">
          <Input required minLength={3} maxLength={40} pattern="[a-zA-Z0-9_.-]{3,40}"
            value={username} onChange={(event) => setUsername(event.target.value)} />
        </Field>
      )}
      {info && !info.member && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Character name"><Input required maxLength={60} value={join.name} onChange={(e) => setJoin({ ...join, name: e.target.value })} /></Field>
          <Field label="Level"><Input type="number" required min={1} max={999} value={join.level} onChange={(e) => setJoin({ ...join, level: Number(e.target.value) })} /></Field>
          <Field label="Class / job">
            <Select required value={join.job} onChange={(e) => setJoin({ ...join, job: e.target.value })}>
              {info.jobs.map((job) => <option key={job.value} value={job.value}>{job.label}</option>)}
            </Select>
          </Field>
          <Field label="Role">
            <Select required value={join.role} onChange={(e) => setJoin({ ...join, role: e.target.value })}>
              {info.roles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
            </Select>
          </Field>
        </div>
      )}
      <Button type="submit" disabled={busy}>{info ? 'Join guild' : 'Check invitation'}</Button>
    </form>
  )
}
