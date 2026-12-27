import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { Badge, Button, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea } from '../components/ui/index.ts'
import type { BiddingEntry } from '../types/guild.ts'
import { formatDate, newest } from '../utils/format.ts'

export default function BiddingPage() {
  const { data, me, can, run, memberName, options } = useGuild()
  const { confirm } = useFeedback()
  const [editing, setEditing] = useState<BiddingEntry | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ category: '', item_name: '', description: '', quantity: '1' })

  const entries = data.bidding_entries ?? []
  const activeCategories = options('bidding_category')
  const categories = data.guild_master_data
    .filter((item) => item.category === 'bidding_category'
      && (item.is_active || entries.some((entry) => entry.category === item.value)))
    .sort((a, b) => a.sort_order - b.sort_order)

  function open(item?: BiddingEntry, category?: string) {
    setEditing(item ?? 'new')
    setForm({
      category: item?.category ?? category ?? activeCategories[0]?.value ?? '',
      item_name: item?.item_name ?? '',
      description: item?.description ?? '',
      quantity: String(item?.quantity ?? 1),
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const body = { ...form, quantity: Number(form.quantity) }
    try {
      if (editing && editing !== 'new') await run('put', `/bidding/${editing.id}`, body, 'Reservation updated')
      else await run('post', '/bidding', body, 'Reservation added')
      setEditing(null)
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function remove(item: BiddingEntry) {
    if (await confirm({
      title: 'Delete reservation',
      message: `Delete the reservation for ${item.item_name}?`,
      confirmLabel: 'Delete',
      danger: true,
    })) {
      await run('delete', `/bidding/${item.id}`, undefined, 'Reservation deleted').catch(() => undefined)
    }
  }

  return (
    <>
      <PageHeader
        title="Bidding Reservations"
        description="Reserve the items you need in each category."
        actions={!data.admin_view && (
          <Button disabled={!activeCategories.length} onClick={() => open()}><Plus size={16} />New reservation</Button>
        )}
      />

      {!categories.length ? <EmptyState title="No bidding categories" /> : (
        <div className="flex items-start gap-4 overflow-x-auto pb-4">
          {categories.map((category) => {
            const rows = entries.filter((entry) => entry.category === category.value).sort(newest)
            return (
              <section key={category.id} aria-label={category.label} className="w-64 min-w-64 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-sm font-semibold" title={category.label}>
                    {category.label} ({rows.length})
                  </h2>
                  {!category.is_active && <Badge>Inactive</Badge>}
                </div>
                {!data.admin_view && category.is_active && (
                  <button type="button" aria-label={`Add reservation to ${category.label}`}
                    className="mt-2 flex items-center gap-1 text-xs text-muted hover:text-foreground"
                    onClick={() => open(undefined, category.value)}>
                    <Plus size={15} />Add reservation
                  </button>
                )}
                <div className="mt-3 space-y-2">
                  {rows.map((item) => (
                    <article key={item.id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="min-w-0 break-words text-sm font-medium">{item.item_name}</h3>
                        <span className="shrink-0 rounded-md bg-secondary/30 px-1.5 py-0.5 text-xs">Qty {item.quantity}</span>
                      </div>
                      <p className="mt-1 break-words text-xs">{memberName(item.member_id)}</p>
                      {item.description && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted">{item.description}</p>}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <time dateTime={item.created_at} className="text-[11px] text-muted">{formatDate(item.created_at)}</time>
                        {!data.admin_view && (item.member_id === me.id || can('bidding')) && (
                          <div className="flex shrink-0 items-center gap-1">
                            <button type="button" aria-label={`Edit ${item.item_name}`} title="Edit"
                              className="rounded p-1 text-muted hover:bg-secondary/30 hover:text-foreground"
                              onClick={() => open(item)}><Pencil size={13} /></button>
                            <button type="button" aria-label={`Delete ${item.item_name}`} title="Delete"
                              className="rounded p-1 text-muted hover:bg-secondary/30 hover:text-danger"
                              onClick={() => void remove(item)}><Trash2 size={13} /></button>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                  {!rows.length && <p className="text-xs text-muted">No reservations yet.</p>}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New bidding reservation' : 'Edit bidding reservation'} onClose={() => setEditing(null)}>
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <Field label="Category">
              <Select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {options('bidding_category', editing !== 'new' ? editing.category : undefined).map((item) => (
                  <option key={item.value} value={item.value}>{item.label}{item.is_active ? '' : ' (inactive)'}</option>
                ))}
              </Select>
            </Field>
            <Field label="Item name">
              <Input required maxLength={150} value={form.item_name} onChange={(e) => setForm({ ...form, item_name: e.target.value })} />
            </Field>
            <Field label="Description (optional)">
              <Textarea maxLength={3000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <Field label="Quantity">
              <Input type="number" required min={1} max={100000} step={1} value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save reservation'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
