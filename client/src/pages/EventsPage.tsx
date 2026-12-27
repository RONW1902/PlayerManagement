import { useState, type FormEvent } from 'react'
import { CalendarDays, Plus, Swords } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { Badge, Button, Card, Dropdown, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea } from '../components/ui/index.ts'
import type { EventParticipant, GuildEvent } from '../types/guild.ts'
import { formatDate, toIso, toLocalInput } from '../utils/format.ts'

export default function EventsPage() {
  const { data, me, can, run, memberName, options, label } = useGuild()
  const { confirm } = useFeedback()
  const [editing, setEditing] = useState<GuildEvent | 'new' | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    title: '', description: '', starts_at: '', category: 'MVP Hunt',
    max_participants: 10, raid_team_id: '',
  })

  const events = [...data.events].sort((a, b) => a.starts_at.localeCompare(b.starts_at))

  function open(item?: GuildEvent) {
    setEditing(item ?? 'new')
    setForm({
      title: item?.title ?? '',
      description: item?.description ?? '',
      starts_at: toLocalInput(item?.starts_at ?? new Date(Date.now() + 86400000).toISOString()),
      category: item?.category ?? options('event_category')[0]?.value ?? '',
      max_participants: item?.max_participants ?? 10,
      raid_team_id: item?.raid_team_id ?? '',
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      const body = { ...form, starts_at: toIso(form.starts_at), raid_team_id: form.raid_team_id || null }
      if (editing && editing !== 'new') await run('put', `/events/${editing.id}`, body, 'Event updated')
      else await run('post', '/events', body, 'Event created')
      setEditing(null)
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function remove(item: GuildEvent) {
    if (await confirm({ title: 'Delete event', message: `Delete ${item.title}?`, confirmLabel: 'Delete', danger: true })) {
      await run('delete', `/events/${item.id}`, undefined, 'Event deleted').catch(() => undefined)
    }
  }

  async function cancel(item: GuildEvent) {
    if (await confirm({ title: 'Cancel registration', message: `Cancel your registration for ${item.title}?`, confirmLabel: 'Cancel registration' })) {
      await run('delete', `/events/${item.id}/register`, undefined, 'Registration cancelled').catch(() => undefined)
    }
  }

  const viewed = data.events.find((item) => item.id === viewing)

  return (
    <>
      <PageHeader
        title="Events"
        description="Coordinate hunts, guild wars, and guild meetings."
        actions={can('events') && <Button onClick={() => open()}><Plus size={16} />New event</Button>}
      />
      {!events.length ? <EmptyState title="No events yet" /> : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {events.map((event) => {
            const participants = data.event_participants.filter((item) => item.event_id === event.id)
            const registered = participants.some((item) => item.member_id === me.id)
            const team = data.raid_teams.find((item) => item.id === event.raid_team_id)
            const full = participants.length >= event.max_participants
            return (
              <Card key={event.id} className="flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <Badge>{label('event_category', event.category)}</Badge>
                  {can('events') && (
                    <Dropdown items={[
                      { label: 'Edit', onClick: () => open(event) },
                      { label: 'Delete', danger: true, onClick: () => void remove(event) },
                    ]} />
                  )}
                </div>
                <h2 className="mt-3 text-lg font-semibold">{event.title}</h2>
                <p className="mt-2 flex items-center gap-2 text-xs text-accent"><CalendarDays size={14} />{formatDate(event.starts_at)}</p>
                {team && <p className="mt-2 flex items-center gap-2 text-xs text-muted"><Swords size={14} />{team.name}</p>}
                <p className="mt-3 flex-1 whitespace-pre-wrap text-sm font-light text-muted">{event.description}</p>
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs text-muted">
                    <span>Participants</span><span>{participants.length} / {event.max_participants}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-accent transition-all duration-200" style={{ width: `${Math.min(100, participants.length / event.max_participants * 100)}%` }} />
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setViewing(event.id)}>Participants</Button>
                  {!data.admin_view && (registered
                    ? <Button variant="ghost" size="sm" onClick={() => void cancel(event)}>Cancel registration</Button>
                    : <Button size="sm" disabled={full} onClick={() => void run('post', `/events/${event.id}/register`, {}, 'Registered for event').catch(() => undefined)}>
                        {full ? 'Event full' : 'Register'}
                      </Button>)}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {viewed && (
        <Modal title={`${viewed.title} participants`} onClose={() => setViewing(null)}>
          <div className="space-y-3">
            {!data.event_participants.some((item) => item.event_id === viewed.id) && <p className="text-sm text-muted">No participants yet.</p>}
            {data.event_participants.filter((item) => item.event_id === viewed.id).map((participant) => (
              <div key={participant.id} className="flex items-center justify-between gap-3">
                <span className="text-sm">{memberName(participant.member_id)}</span>
                {can('events') ? (
                  <div className="flex items-center gap-2">
                    <Select
                      aria-label={`Attendance for ${memberName(participant.member_id)}`}
                      className="!w-auto"
                      value={participant.attendance}
                      onChange={(e) => void run('patch', `/events/${viewed.id}/participants/${participant.id}`, {
                        attendance: e.target.value as EventParticipant['attendance'],
                      }).catch(() => undefined)}
                    >
                      <option>Registered</option>
                      <option>Present</option>
                      <option>Absent</option>
                    </Select>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        if (await confirm({
                          title: 'Remove participant',
                          message: `Remove ${memberName(participant.member_id)} from this event?`,
                          confirmLabel: 'Remove',
                          danger: true,
                        })) {
                          await run('delete', `/events/${viewed.id}/participants/${participant.id}`, undefined, 'Participant removed').catch(() => undefined)
                        }
                      }}
                    >Remove</Button>
                  </div>
                ) : <Badge>{participant.attendance}</Badge>}
              </div>
            ))}
          </div>
        </Modal>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New event' : 'Edit event'} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Title"><Input required maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <Field label="Description"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Date / time"><Input type="datetime-local" required value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} /></Field>
              <Field label="Category">
                <Select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {options('event_category', editing && editing !== 'new' ? editing.category : undefined).map((item) => (
                    <option key={item.value} value={item.value}>{item.label}{item.is_active ? '' : ' (inactive)'}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Maximum participants"><Input type="number" required min={1} value={form.max_participants} onChange={(e) => setForm({ ...form, max_participants: Number(e.target.value) })} /></Field>
              <Field label="Linked raid team (optional)">
                <Select value={form.raid_team_id} onChange={(e) => setForm({ ...form, raid_team_id: e.target.value })}>
                  <option value="">None</option>
                  {data.raid_teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                </Select>
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save event'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
