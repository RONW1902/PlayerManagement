import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  DndContext, MouseSensor, TouchSensor, useDraggable, useDroppable,
  useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { Check, GripVertical, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { Avatar } from '../components/ui/Avatar.tsx'
import { Badge } from '../components/ui/Badge.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card } from '../components/ui/Card.tsx'
import { Dropdown } from '../components/ui/Dropdown.tsx'
import { EmptyState, PageHeader } from '../components/ui/Feedback.tsx'
import { Input } from '../components/ui/Input.tsx'
import { Field } from '../components/ui/Label.tsx'
import { Modal } from '../components/ui/Modal.tsx'
import { ProgressRing } from '../components/ui/Charts.tsx'
import { Select } from '../components/ui/Select.tsx'
import { Textarea } from '../components/ui/Textarea.tsx'
import type { Character, PartyMember, RaidParty } from '../types/guild.ts'

function DraggableCharacter({
  characterId,
  disabled,
  children,
}: {
  characterId: string
  disabled: boolean
  children: ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `character:${characterId}`,
    data: { characterId },
    disabled,
  })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={`relative ${isDragging ? 'z-40 opacity-80' : ''}`}
      {...listeners}
      {...attributes}
    >
      {children}
    </div>
  )
}

function DropSlot({
  partyId,
  slot,
  children,
}: {
  partyId: string
  slot: number
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `${partyId}:${slot}`,
    data: { partyId, slot },
  })
  return (
    <div ref={setNodeRef} className={`rounded-xl transition duration-200 ${isOver ? 'ring-2 ring-accent' : ''}`}>
      {children}
    </div>
  )
}

type Dialog =
  | { type: 'create' }
  | { type: 'rename' }
  | { type: 'party'; party: RaidParty }
  | null

export default function RaidTeamsPage() {
  const { data, me, can, run, isOnline, refresh, label } = useGuild()
  const roles = data.guild_master_data
    .filter((item) => item.category === 'combat_role')
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((item) => item.value)
  const { confirm, toast } = useFeedback()
  const editable = can('raids')
  const [selectedTeamId, setSelectedTeamId] = useState('')
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [job, setJob] = useState('')
  const [role, setRole] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState('#2fbf8a')
  const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<{ teamId: string; assignments: PartyMember[] } | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const queue = useRef<Promise<void>>(Promise.resolve())
  const pending = useRef(0)
  const failed = useRef(false)

  const team = data.raid_teams.find((item) => item.id === selectedTeamId) ?? data.raid_teams[0]
  const parties = team
    ? data.raid_parties.filter((party) => party.raid_team_id === team.id).sort((a, b) => a.sort_order - b.sort_order)
    : []
  const assignments = team
    ? local?.teamId === team.id
      ? local.assignments
      : data.party_members.filter((item) => item.raid_team_id === team.id)
    : []
  const myCharacter = data.characters.find((character) => character.member_id === me.id)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )

  function enqueue(next: PartyMember[], request: () => Promise<unknown>) {
    if (!team) return
    const teamId = team.id
    setLocal({ teamId, assignments: next })
    setSaveState('saving')
    pending.current += 1
    queue.current = queue.current.then(async () => {
      try {
        if (failed.current) return
        await request()
      } catch {
        failed.current = true
      } finally {
        pending.current -= 1
        if (pending.current === 0) {
          if (failed.current) {
            await refresh()
            setSaveState('error')
          } else {
            setSaveState('saved')
          }
          failed.current = false
          setLocal(null)
        }
      }
    })
  }

  function assign(characterId: string, partyId: string, slot: number) {
    if (!team) return
    const source = assignments.find((item) => item.character_id === characterId)
    const target = assignments.find((item) => item.party_id === partyId && item.slot_index === slot)
    if (!editable && (characterId !== myCharacter?.id || source || target)) {
      toast('You can only join an empty slot with your own character.', 'error')
      return
    }
    if (target?.character_id === characterId) {
      setSelectedCharacterId(null)
      return
    }
    const next = assignments.filter((item) => item !== source && item !== target)
    const base = { guild_id: data.guild.id, raid_team_id: team.id, created_at: new Date().toISOString() }
    next.push({ ...base, id: crypto.randomUUID(), party_id: partyId, character_id: characterId, slot_index: slot })
    if (source && target) {
      next.push({
        ...base, id: crypto.randomUUID(), party_id: source.party_id,
        character_id: target.character_id, slot_index: source.slot_index,
      })
    }
    setSelectedCharacterId(null)
    const teamId = team.id
    enqueue(next, () => run('post', `/raids/${teamId}/assign`, {
      character_id: characterId, party_id: partyId, slot_index: slot,
    }))
  }

  function removeCharacter(characterId: string) {
    if (!team) return
    const teamId = team.id
    enqueue(
      assignments.filter((item) => item.character_id !== characterId),
      () => run('delete', `/raids/${teamId}/characters/${characterId}`),
    )
  }

  function onDragEnd(event: DragEndEvent) {
    const characterId = event.active.data.current?.characterId as string | undefined
    const target = event.over?.data.current as { partyId: string; slot: number } | undefined
    if (characterId && target) assign(characterId, target.partyId, target.slot)
  }

  function openDialog(next: Dialog) {
    setDialog(next)
    if (next?.type === 'rename' && team) {
      setName(team.name)
      setDescription(team.description)
    } else if (next?.type === 'party') {
      setName(next.party.name)
      setColor(next.party.color)
    } else {
      setName('')
      setDescription('')
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!dialog) return
    setBusy(true)
    try {
      if (dialog.type === 'create') {
        const created = await run<{ id: string }>('post', '/raids', { name, description }, 'Raid team created')
        setSelectedTeamId(created.id)
      } else if (dialog.type === 'rename' && team) {
        await run('patch', `/raids/${team.id}`, { name, description }, 'Raid team updated')
      } else if (dialog.type === 'party') {
        await run('patch', `/parties/${dialog.party.id}`, { name, color }, 'Party updated')
      }
      setDialog(null)
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function deleteTeam() {
    if (!team) return
    if (await confirm({
      title: 'Delete raid team',
      message: `Delete ${team.name} and all of its parties?`,
      confirmLabel: 'Delete',
      danger: true,
    })) {
      await run('delete', `/raids/${team.id}`, undefined, 'Raid team deleted').catch(() => undefined)
    }
  }

  async function deleteParty(party: RaidParty) {
    if (await confirm({
      title: 'Remove party',
      message: `Remove ${party.name}? Its members will be unassigned from this raid team.`,
      confirmLabel: 'Remove',
      danger: true,
    })) {
      await run('delete', `/parties/${party.id}`, undefined, 'Party removed').catch(() => undefined)
    }
  }

  function characterInfo(character: Character) {
    return (
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{character.name}</p>
        <p className="truncate text-xs font-light text-muted">
          Lv. {character.level} · {label('job', character.job)} · {label('combat_role', character.role)}
        </p>
      </div>
    )
  }

  const available = data.characters.filter((character) =>
    !assignments.some((item) => item.character_id === character.id) &&
    character.name.toLowerCase().includes(search.toLowerCase()) &&
    (!job || character.job === job) &&
    (!role || character.role === role),
  )
  const jobOptions = [...new Set(data.characters.map((character) => character.job))].sort()
  const totalSlots = parties.length * 5

  return (
    <>
      <PageHeader
        title="Raid Teams"
        description="Organize your guild into parties of five. Changes save automatically."
        actions={editable && <Button onClick={() => openDialog({ type: 'create' })}><Plus size={16} />New raid team</Button>}
      />

      {!team ? (
        <EmptyState title="No raid teams yet" description="Create a raid team to start organizing your guild." />
      ) : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="mb-5 flex gap-3 overflow-x-auto pb-1">
            {data.raid_teams.map((item) => {
              const count = data.raid_parties.filter((party) => party.raid_team_id === item.id).length * 5
              const filled = data.party_members.filter((member) => member.raid_team_id === item.id).length
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={saveState === 'saving'}
                  onClick={() => {
                    setSelectedTeamId(item.id)
                    setSelectedCharacterId(null)
                    setSaveState('idle')
                  }}
                  className={`surface min-w-56 text-left !p-4 ${item.id === team.id ? '!border-accent' : ''}`}
                >
                  <p className="truncate font-medium">{item.name}</p>
                  <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted">
                    <span>{filled}/{count} slots filled</span>
                    <span>{item.is_active ? 'Active' : 'Inactive'}</span>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-5">
              <Card className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-4">
                  <ProgressRing value={totalSlots ? (assignments.length / totalSlots) * 100 : 0} />
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-semibold">{team.name}</h2>
                    {team.description && <p className="text-sm font-light text-muted">{team.description}</p>}
                    <p className="mt-1 text-xs text-muted">{totalSlots - assignments.length} of {totalSlots} slots remaining</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span aria-live="polite" className="text-xs text-muted">
                    {saveState === 'saving' && 'Saving...'}
                    {saveState === 'saved' && <span className="inline-flex items-center gap-1"><Check size={14} />Saved</span>}
                    {saveState === 'error' && <span className="text-danger">Save failed</span>}
                  </span>
                  {editable && (
                    <Dropdown items={[
                      { label: 'Edit raid team', onClick: () => openDialog({ type: 'rename' }) },
                      {
                        label: team.is_active ? 'Mark as inactive' : 'Mark as active',
                        onClick: () => {
                          void run('patch', `/raids/${team.id}`, { is_active: !team.is_active }, 'Raid team updated').catch(() => undefined)
                        },
                      },
                      { label: 'Delete raid team', danger: true, onClick: () => void deleteTeam() },
                    ]} />
                  )}
                </div>
              </Card>

              {selectedCharacterId && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm">
                  <span>
                    Selected <strong>{data.characters.find((item) => item.id === selectedCharacterId)?.name}</strong>.
                    Choose a slot to assign, move, or swap.
                  </span>
                  <Button size="icon" variant="ghost" aria-label="Clear selection" onClick={() => setSelectedCharacterId(null)}>
                    <X size={16} />
                  </Button>
                </div>
              )}

              <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
                {parties.map((party) => {
                  const partyAssignments = assignments.filter((item) => item.party_id === party.id)
                  return (
                    <Card key={party.id}>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: party.color }} />
                          <h3 className="truncate font-semibold">{party.name}</h3>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-muted">{5 - partyAssignments.length} empty</span>
                          {editable && (
                            <Dropdown items={[
                              { label: 'Edit party', onClick: () => openDialog({ type: 'party', party }) },
                              { label: 'Remove party', danger: true, onClick: () => void deleteParty(party) },
                            ]} />
                          )}
                        </div>
                      </div>
                      <div className="mb-4 flex flex-wrap gap-1.5">
                        {roles.map((item) => {
                          const count = partyAssignments.filter((assignment) =>
                            data.characters.find((character) => character.id === assignment.character_id)?.role === item,
                          ).length
                          return <Badge key={item}>{label('combat_role', item)} {count}</Badge>
                        })}
                      </div>
                      <div className="space-y-2">
                        {[1, 2, 3, 4, 5].map((slot) => {
                          const assignment = partyAssignments.find((item) => item.slot_index === slot)
                          const character = assignment
                            ? data.characters.find((item) => item.id === assignment.character_id)
                            : undefined
                          return (
                            <DropSlot key={slot} partyId={party.id} slot={slot}>
                              {character ? (
                                <div className={`flex items-center gap-1 rounded-xl border p-1.5 transition duration-200 ${
                                  selectedCharacterId === character.id ? 'border-accent bg-accent/10' : 'border-border'
                                }`}>
                                  <div className="min-w-0 flex-1">
                                    <DraggableCharacter characterId={character.id} disabled={!editable}>
                                      <button
                                        type="button"
                                        className="flex w-full items-center gap-2 rounded-lg text-left"
                                        onClick={() => {
                                          if (selectedCharacterId && selectedCharacterId !== character.id) {
                                            assign(selectedCharacterId, party.id, slot)
                                          } else if (editable) {
                                            setSelectedCharacterId(selectedCharacterId === character.id ? null : character.id)
                                          }
                                        }}
                                      >
                                        {editable && <GripVertical size={14} className="shrink-0 text-muted" />}
                                        <Avatar name={character.name} online={isOnline(character.member_id)} />
                                        {characterInfo(character)}
                                      </button>
                                    </DraggableCharacter>
                                  </div>
                                  {(editable || character.member_id === me.id) && (
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      aria-label={`Remove ${character.name} from party`}
                                      onClick={() => removeCharacter(character.id)}
                                    >
                                      <X size={15} />
                                    </Button>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!selectedCharacterId && (editable || !myCharacter || assignments.some((item) => item.character_id === myCharacter.id))}
                                  onClick={() => {
                                    if (selectedCharacterId) assign(selectedCharacterId, party.id, slot)
                                    else if (!editable && myCharacter) assign(myCharacter.id, party.id, slot)
                                  }}
                                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-secondary/70 px-3 py-2 text-xs text-muted transition duration-200 hover:border-accent hover:text-accent"
                                >
                                  <Plus size={14} />
                                  {!editable && !selectedCharacterId && myCharacter && !assignments.some((item) => item.character_id === myCharacter.id)
                                    ? `Join slot ${slot}`
                                    : `Empty slot ${slot}`}
                                </button>
                              )}
                            </DropSlot>
                          )
                        })}
                      </div>
                    </Card>
                  )
                })}
                {editable && (
                  <button
                    type="button"
                    onClick={() => void run('post', `/raids/${team.id}/parties`, {}, 'Party added').catch(() => undefined)}
                    className="flex min-h-40 items-center justify-center gap-2 rounded-[18px] border border-dashed border-secondary text-muted transition duration-200 hover:border-accent hover:text-accent"
                  >
                    <Plus size={18} /> Add party
                  </button>
                )}
              </div>
            </div>

            <Card className="xl:sticky xl:top-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-semibold">Available members</h2>
                <Badge>{available.length}</Badge>
              </div>
              <div className="space-y-2">
                <div className="relative">
                  <Search size={15} className="pointer-events-none absolute top-3 left-3 text-muted" />
                  <Input aria-label="Search available members" placeholder="Search members" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Select aria-label="Filter by class" value={job} onChange={(event) => setJob(event.target.value)}>
                    <option value="">All classes</option>
                    {jobOptions.map((item) => <option key={item} value={item}>{label('job', item)}</option>)}
                  </Select>
                  <Select aria-label="Filter by role" value={role} onChange={(event) => setRole(event.target.value)}>
                    <option value="">All roles</option>
                    {roles.map((item) => <option key={item} value={item}>{label('combat_role', item)}</option>)}
                  </Select>
                </div>
              </div>
              <div className="mt-4 max-h-[600px] space-y-2 overflow-y-auto">
                {available.length === 0 && <p className="py-6 text-center text-sm text-muted">No available members match.</p>}
                {available.map((character) => (
                  <DraggableCharacter key={character.id} characterId={character.id} disabled={!editable && character.id !== myCharacter?.id}>
                    <button
                      type="button"
                      disabled={!editable && character.id !== myCharacter?.id}
                      aria-pressed={selectedCharacterId === character.id}
                      onClick={() => setSelectedCharacterId(selectedCharacterId === character.id ? null : character.id)}
                      className={`flex w-full items-center gap-2 rounded-xl border p-2 text-left transition duration-200 ${
                        selectedCharacterId === character.id ? 'border-accent bg-accent/10' : 'border-border hover:border-accent/40'
                      }`}
                    >
                      <Avatar name={character.name} online={isOnline(character.member_id)} />
                      {characterInfo(character)}
                    </button>
                  </DraggableCharacter>
                ))}
              </div>
            </Card>
          </div>
        </DndContext>
      )}

      {dialog && (
        <Modal
          title={dialog.type === 'create' ? 'Create raid team' : dialog.type === 'rename' ? 'Edit raid team' : 'Edit party'}
          onClose={() => setDialog(null)}
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="Name">
              <Input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            {dialog.type === 'party' ? (
              <Field label="Color">
                <Input type="color" value={color} onChange={(event) => setColor(event.target.value)} />
              </Field>
            ) : (
              <Field label="Description">
                <Textarea value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} />
              </Field>
            )}
            <div className="flex justify-end gap-2">
              {dialog.type === 'party' && (
                <Button
                  variant="danger"
                  className="mr-auto"
                  onClick={() => {
                    const party = dialog.party
                    setDialog(null)
                    void deleteParty(party)
                  }}
                >
                  <Trash2 size={15} /> Remove
                </Button>
              )}
              <Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save'}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
