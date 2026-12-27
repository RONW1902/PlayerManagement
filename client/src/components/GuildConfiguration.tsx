import { useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { api, errorMessage } from '../api/api.ts'
import { useFeedback } from './ToastProvider.tsx'
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Table } from './ui/index.ts'
import {
  accessModules, masterCategories,
  type GuildRole, type MasterCategory, type MasterData, type Permission,
} from '../types/guild.ts'

interface SaveProps {
  basePath: string
  onSaved: () => Promise<void>
  readOnly?: boolean
}

export function MasterDataSettings({ items, basePath, onSaved, readOnly = false }: SaveProps & { items: MasterData[] }) {
  const { confirm, toast } = useFeedback()
  const [category, setCategory] = useState<MasterCategory>('job')
  const [editing, setEditing] = useState<{ id: string | null; label: string; is_active: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const entries = items.filter((item) => item.category === category).sort((a, b) => a.sort_order - b.sort_order)
  const maxLength = category === 'job' || category === 'combat_role' ? 60 : 100

  async function request(method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: unknown) {
    setBusy(true)
    try {
      await api.request({ method, url: `${basePath}/master-data${path}`, data: body })
      await onSaved()
      return true
    } catch (error) {
      toast(errorMessage(error), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    const values = { label: editing.label, is_active: editing.is_active }
    const saved = editing.id
      ? await request('put', `/${editing.id}`, values)
      : await request('post', '', { ...values, category })
    if (saved) {
      setEditing(null)
      toast('Master data saved')
    }
  }

  async function remove(item: MasterData) {
    if (await confirm({
      title: 'Delete master data',
      message: `Delete "${item.label}"?`,
      confirmLabel: 'Delete',
      danger: true,
    })) await request('delete', `/${item.id}`)
  }

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <Field label="List" className="w-full sm:w-72">
          <Select value={category} onChange={(event) => setCategory(event.target.value as MasterCategory)}>
            {masterCategories.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </Select>
        </Field>
        {!readOnly && <Button size="sm" onClick={() => setEditing({ id: null, label: '', is_active: true })}>
          <Plus size={15} />Add entry
        </Button>}
      </div>
      <p className="mb-4 text-sm text-muted">Inactive entries remain on existing records and cannot be selected for new ones.</p>
      {entries.length ? (
        <Table
          rows={entries}
          columns={[
            { key: 'label', header: 'Name', render: (item) => item.label },
            {
              key: 'status', header: 'Status',
              render: (item) => <Badge tone={item.is_active ? 'success' : 'default'}>{item.is_active ? 'Active' : 'Inactive'}</Badge>,
            },
            {
              key: 'order', header: 'Order',
              render: (item) => {
                const index = entries.findIndex((entry) => entry.id === item.id)
                return (
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" aria-label={`Move ${item.label} up`} disabled={busy || index === 0}
                      onClick={() => void request('patch', `/${item.id}/move`, { direction: 'up' })}><ArrowUp size={14} /></Button>
                    <Button size="sm" variant="ghost" aria-label={`Move ${item.label} down`} disabled={busy || index === entries.length - 1}
                      onClick={() => void request('patch', `/${item.id}/move`, { direction: 'down' })}><ArrowDown size={14} /></Button>
                  </div>
                )
              },
            },
            {
              key: 'actions', header: '',
              render: (item) => (
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" disabled={busy}
                    onClick={() => setEditing({ id: item.id, label: item.label, is_active: item.is_active })}>Edit</Button>
                  <Button size="sm" variant="ghost" disabled={busy}
                    onClick={() => void request('put', `/${item.id}`, { label: item.label, is_active: !item.is_active })}>
                    {item.is_active ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(item)}>Delete</Button>
                </div>
              ),
            },
          ].filter((column) => !readOnly || (column.key !== 'order' && column.key !== 'actions'))}
        />
      ) : <EmptyState title="No entries yet" />}

      {editing && (
        <Modal title={editing.id ? 'Edit entry' : 'Add entry'} onClose={() => setEditing(null)}>
          <form onSubmit={save} className="space-y-4">
            <Field label="Name">
              <Input required autoFocus maxLength={maxLength} value={editing.label}
                onChange={(event) => setEditing({ ...editing, label: event.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={editing.is_active}
                onChange={(event) => setEditing({ ...editing, is_active: event.target.checked })} />
              Active
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>Save</Button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  )
}

export function RolesSettings({ roles, basePath, onSaved, readOnly = false }: SaveProps & { roles: GuildRole[] }) {
  const { confirm, toast } = useFeedback()
  const [editing, setEditing] = useState<{
    id: string | null; key: string; name: string; level: number; permissions: Permission[]
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const sorted = [...roles].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name))

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    setBusy(true)
    try {
      const body = { name: editing.name, level: editing.level, permissions: editing.permissions }
      if (editing.id) await api.put(`${basePath}/roles/${editing.id}`, body)
      else await api.post(`${basePath}/roles`, body)
      await onSaved()
      setEditing(null)
      toast('Role saved')
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function remove(role: GuildRole) {
    if (!(await confirm({
      title: 'Delete role',
      message: `Delete the "${role.name}" role?`,
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    try {
      await api.delete(`${basePath}/roles/${role.id}`)
      await onSaved()
      toast('Role deleted')
    } catch (error) {
      toast(errorMessage(error), 'error')
    }
  }

  function toggle(module: typeof accessModules[number]['key'], action: 'view' | 'manage', checked: boolean) {
    if (!editing) return
    const next = new Set(editing.permissions)
    const view: Permission = `view_${module}`
    if (action === 'manage') {
      if (checked) {
        next.add(module)
        next.add(view)
      } else next.delete(module)
    } else if (checked) {
      next.add(view)
    } else {
      next.delete(view)
      next.delete(module)
    }
    setEditing({ ...editing, permissions: [...next] })
  }

  const leader = editing?.key === 'guild_master'

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Roles and access</h2>
          <p className="mt-1 text-sm text-muted">Only the Guild Leader can invite members and manage guild settings.</p>
        </div>
        {!readOnly && <Button size="sm" onClick={() => setEditing({
          id: null, key: '', name: '', level: 1,
          permissions: accessModules.map((module) => `view_${module.key}` as Permission),
        })}><Plus size={15} />Add role</Button>}
      </div>
      <Table
        rows={sorted}
        columns={[
          { key: 'name', header: 'Role', render: (role) => role.name },
          { key: 'level', header: 'Level', render: (role) => role.level },
          {
            key: 'access', header: 'Access',
            render: (role) => role.key === 'guild_master' ? 'Full guild access' : (
              <span>
                {accessModules.filter((module) => role.permissions.includes(module.key) || role.permissions.includes(`view_${module.key}`)).length}
                {' '}viewable,{' '}
                {accessModules.filter((module) => role.permissions.includes(module.key)).length} manageable
              </span>
            ),
          },
          {
            key: 'actions', header: '',
            render: (role) => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEditing({
                  id: role.id,
                  key: role.key,
                  name: role.name,
                  level: role.key === 'guild_master' ? 99 : role.level,
                  permissions: [...role.permissions],
                })}>{readOnly ? 'View' : 'Edit'}</Button>
                {!readOnly && role.key !== 'guild_master' && role.key !== 'member' && (
                  <Button size="sm" variant="ghost" onClick={() => void remove(role)}>Delete</Button>
                )}
              </div>
            ),
          },
        ]}
      />

      {editing && (
        <Modal title={readOnly ? 'View role' : editing.id ? 'Edit role' : 'Add role'} onClose={() => setEditing(null)}>
          <form onSubmit={(event) => {
            if (readOnly) event.preventDefault()
            else void save(event)
          }} className="space-y-4">
            <Field label="Role name">
              <Input required disabled={readOnly} maxLength={60} value={editing.name}
                onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </Field>
            {leader && <p className="text-sm text-muted">The Guild Leader always has full access to the guild.</p>}
            {(!leader || readOnly) && (
              <>
                <Field label={readOnly ? 'Hierarchy level' : 'Hierarchy level (0–99)'}>
                  <Input type="number" required disabled={readOnly} min={0} max={readOnly && leader ? 100 : 99} step={1}
                    value={readOnly && leader ? 100 : editing.level}
                    onChange={(event) => setEditing({ ...editing, level: Number(event.target.value) })} />
                </Field>
                {!readOnly && <p className="text-xs text-muted">Members who manage other members can only edit members with a lower level.</p>}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs text-muted">
                        <th className="py-2 font-normal">Module</th>
                        <th className="py-2 text-center font-normal">View</th>
                        <th className="py-2 text-center font-normal">Manage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {accessModules.map((module) => (
                        <tr key={module.key} className="border-b border-border last:border-0">
                          <td className="py-2">{module.label}</td>
                          <td className="py-2 text-center">
                            <input type="checkbox" aria-label={`View ${module.label}`} disabled={readOnly}
                              checked={(readOnly && leader) || editing.permissions.includes(`view_${module.key}`) || editing.permissions.includes(module.key)}
                              onChange={(event) => toggle(module.key, 'view', event.target.checked)} />
                          </td>
                          <td className="py-2 text-center">
                            <input type="checkbox" aria-label={`Manage ${module.label}`} disabled={readOnly}
                              checked={(readOnly && leader) || editing.permissions.includes(module.key)}
                              onChange={(event) => toggle(module.key, 'manage', event.target.checked)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>{readOnly ? 'Close' : 'Cancel'}</Button>
              {!readOnly && <Button type="submit" disabled={busy}>Save role</Button>}
            </div>
          </form>
        </Modal>
      )}
    </Card>
  )
}
