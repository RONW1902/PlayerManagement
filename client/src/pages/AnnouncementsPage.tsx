import { useState, type FormEvent } from 'react'
import { CalendarDays, Pin, Plus } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { Badge, Button, Card, Dropdown, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea } from '../components/ui/index.ts'
import type { Announcement } from '../types/guild.ts'
import { formatDate, newest, toIso, toLocalInput } from '../utils/format.ts'

export default function AnnouncementsPage() {
  const { data, can, run, memberName, options, label } = useGuild()
  const { confirm } = useFeedback()
  const [category, setCategory] = useState('')
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null)
  const [form, setForm] = useState({ title: '', description: '', event_at: '', category: 'General', pinned: false })
  const [busy, setBusy] = useState(false)

  const announcements = data.announcements
    .filter((item) => !category || item.category === category)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || newest(a, b))

  function open(item?: Announcement) {
    setEditing(item ?? 'new')
    setForm({
      title: item?.title ?? '',
      description: item?.description ?? '',
      event_at: toLocalInput(item?.event_at),
      category: item?.category ?? options('announcement_category')[0]?.value ?? '',
      pinned: item?.pinned ?? false,
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const body = { ...form, event_at: form.event_at ? toIso(form.event_at) : null }
    try {
      if (editing && editing !== 'new') await run('put', `/announcements/${editing.id}`, body, 'Announcement updated')
      else await run('post', '/announcements', body, 'Announcement published')
      setEditing(null)
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function togglePin(item: Announcement) {
    await run('put', `/announcements/${item.id}`, {
      title: item.title,
      description: item.description,
      event_at: item.event_at,
      category: item.category,
      pinned: !item.pinned,
    }, item.pinned ? 'Announcement unpinned' : 'Announcement pinned').catch(() => undefined)
  }

  async function remove(item: Announcement) {
    if (await confirm({
      title: 'Delete announcement',
      message: `Delete "${item.title}"?`,
      confirmLabel: 'Delete',
      danger: true,
    })) {
      await run('delete', `/announcements/${item.id}`, undefined, 'Announcement deleted').catch(() => undefined)
    }
  }

  return (
    <>
      <PageHeader
        title="Announcements"
        description="News and updates for every member of the guild."
        actions={can('announcements') && <Button onClick={() => open()}><Plus size={16} />New announcement</Button>}
      />
      <Select aria-label="Filter announcements" className="mb-5 !w-auto" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">All categories</option>
        {data.guild_master_data
          .filter((item) => item.category === 'announcement_category')
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </Select>
      <div className="mx-auto max-w-4xl space-y-4">
        {!announcements.length && <EmptyState title="No announcements" description="Guild announcements will appear here." />}
        {announcements.map((item) => (
          <Card key={item.id}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge>{label('announcement_category', item.category)}</Badge>
                  {item.pinned && <Badge tone="success"><Pin size={12} />Pinned</Badge>}
                </div>
                <h2 className="text-lg font-semibold">{item.title}</h2>
                <p className="mt-1 text-xs font-light text-muted">{memberName(item.author_id)} · {formatDate(item.created_at)}</p>
              </div>
              {can('announcements') && (
                <Dropdown items={[
                  { label: 'Edit', onClick: () => open(item) },
                  { label: item.pinned ? 'Unpin' : 'Pin', onClick: () => void togglePin(item) },
                  { label: 'Delete', danger: true, onClick: () => void remove(item) },
                ]} />
              )}
            </div>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-6">{item.description}</p>
            {item.event_at && (
              <p className="mt-4 flex items-center gap-2 text-xs text-accent">
                <CalendarDays size={14} />{formatDate(item.event_at)}
              </p>
            )}
          </Card>
        ))}
      </div>

      {editing && (
        <Modal title={editing === 'new' ? 'New announcement' : 'Edit announcement'} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Title"><Input required maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <Field label="Description"><Textarea required rows={5} maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Category">
                <Select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {options('announcement_category', editing && editing !== 'new' ? editing.category : undefined).map((item) => (
                    <option key={item.value} value={item.value}>{item.label}{item.is_active ? '' : ' (inactive)'}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Event date / time (optional)">
                <Input type="datetime-local" value={form.event_at} onChange={(e) => setForm({ ...form, event_at: e.target.value })} />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-[var(--accent)]" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} />
              Pin announcement
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save announcement'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
