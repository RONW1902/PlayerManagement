import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import {
  ChevronLeft, ChevronRight, Eye, EyeOff, Hand, Maximize, Minimize,
  MousePointer2, Plus, RotateCcw, Route, Save, Trash2, ZoomIn, ZoomOut,
} from 'lucide-react'
import { useGuild } from '../../context/GuildProvider.tsx'
import { useFeedback } from '../ToastProvider.tsx'
import { Avatar, Badge, Button, Dropdown, Field, Input, Select, Textarea } from '../ui/index.ts'
import { createDraft, getPinStyle, type DraftPin, type DraftStep, type PlanDraft } from './plan.ts'
import type { GameMap, PinType, Strategy } from '../../types/guild.ts'

type Selection = { kind: 'pin'; id: string } | { kind: 'path'; id: string } | null
type Gesture =
  | { kind: 'pan'; x: number; y: number; startX: number; startY: number }
  | { kind: 'pin'; id: string }
  | { kind: 'point'; pathId: string; index: number }

export type PlanDialog = 'rename-map' | 'create-plan' | 'rename-plan' | 'duplicate-plan'

interface Props {
  map: GameMap
  plan: Strategy
  plans: Strategy[]
  mapList: ReactNode
  onDirtyChange: (dirty: boolean) => void
  onSelectPlan: (id: string) => void
  onDialog: (kind: PlanDialog) => void
  onDeleteMap: () => void
  onDeletePlan: () => void
}

export function PlanEditor({
  map, plan, plans, mapList, onDirtyChange, onSelectPlan, onDialog, onDeleteMap, onDeletePlan,
}: Props) {
  const { data, can, run, options, label: masterLabel } = useGuild()
  const { confirm, toast } = useFeedback()
  const [draft, setDraft] = useState<PlanDraft>(() => createDraft(data, plan.id))
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft))
  const [tool, setTool] = useState<'select' | 'pin' | 'path' | 'pan'>('select')
  const [selectedPinType, setPinType] = useState<PinType>('Rally Point')
  const activePinTypes = options('pin_type')
  const pinType = activePinTypes.some((item) => item.value === selectedPinType)
    ? selectedPinType
    : activePinTypes[0]?.value ?? ''
  const [activeParty, setActiveParty] = useState<string | null>(null)
  const [hiddenParties, setHiddenParties] = useState<string[]>([])
  const [selection, setSelection] = useState<Selection>(null)
  const [drawing, setDrawing] = useState<{ x: number; y: number; instruction: string }[]>([])
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 })
  const [saving, setSaving] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [stepIndex, setStepIndex] = useState<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)

  const dirty = JSON.stringify(draft) !== baseline
  const editable = can('gameplay') && !presenting
  const conflict = plan.version !== draft.version && dirty

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => {
    if (!dirty && plan.version !== draft.version) {
      const next = createDraft(data, plan.id)
      setDraft(next)
      setBaseline(JSON.stringify(next))
    }
  }, [data, dirty, draft.version, plan.id, plan.version])

  useEffect(() => {
    if (!dirty) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    function fullscreenChanged() {
      if (!document.fullscreenElement) setPresenting(false)
    }
    document.addEventListener('fullscreenchange', fullscreenChanged)
    return () => document.removeEventListener('fullscreenchange', fullscreenChanged)
  }, [])

  const parties = data.raid_parties
    .filter((party) => party.raid_team_id === draft.raid_team_id)
    .sort((a, b) => a.sort_order - b.sort_order)

  function partyColor(id: string | null) {
    if (!id) return '#cbd5e1'
    return draft.parties.find((party) => party.party_id === id)?.color
      ?? parties.find((party) => party.id === id)?.color
      ?? '#cbd5e1'
  }

  function partyName(id: string | null) {
    return parties.find((party) => party.id === id)?.name ?? 'All parties'
  }

  const step = stepIndex !== null ? draft.steps[stepIndex] : undefined
  const highlightedParty = step ? step.party_id : activeParty

  function isVisible(partyId: string | null) {
    return !partyId || !hiddenParties.includes(partyId)
  }

  function opacity(partyId: string | null, kind: 'pin' | 'path', id: string) {
    if (step) {
      if (step.pin_id || step.path_id) {
        if ((kind === 'pin' && step.pin_id === id) || (kind === 'path' && step.path_id === id)) return 1
        return 0.18
      }
      if (step.party_id) return partyId === step.party_id ? 1 : 0.18
      return 1
    }
    if (highlightedParty) return partyId === highlightedParty ? 1 : 0.2
    return 1
  }

  function coordinates(event: { clientX: number; clientY: number }) {
    const rect = canvasRef.current!.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    }
  }

  function capture(event: ReactPointerEvent) {
    const viewport = (event.currentTarget as Element).closest('[data-map-viewport]') as HTMLElement | null
    viewport?.setPointerCapture(event.pointerId)
  }

  function onCanvasPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 1) return
    const point = coordinates(event)
    if (editable && tool === 'pin' && event.button === 0) {
      if (!pinType) return
      const pin: DraftPin = {
        id: crypto.randomUUID(),
        pin_type: pinType,
        label: masterLabel('pin_type', pinType),
        party_id: activeParty,
        description: '',
        character_id: null,
        sequence: null,
        color: null,
        ...point,
      }
      setDraft((current) => ({ ...current, pins: [...current.pins, pin] }))
      setSelection({ kind: 'pin', id: pin.id })
      return
    }
    if (editable && tool === 'path' && event.button === 0) {
      setDrawing((current) => [...current, { ...point, instruction: '' }])
      return
    }
    if (tool === 'pan' || !editable || event.button === 1) {
      gesture.current = { kind: 'pan', x: event.clientX, y: event.clientY, startX: view.x, startY: view.y }
      ;(event.currentTarget.closest('[data-map-viewport]') as HTMLElement | null)?.setPointerCapture(event.pointerId)
      return
    }
    setSelection(null)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = gesture.current
    if (!current) return
    if (current.kind === 'pan') {
      setView((value) => ({
        ...value,
        x: current.startX + event.clientX - current.x,
        y: current.startY + event.clientY - current.y,
      }))
      return
    }
    const point = coordinates(event)
    if (current.kind === 'pin') {
      setDraft((value) => ({
        ...value,
        pins: value.pins.map((pin) => pin.id === current.id ? { ...pin, ...point } : pin),
      }))
    } else {
      setDraft((value) => ({
        ...value,
        paths: value.paths.map((path) => path.id === current.pathId
          ? { ...path, points: path.points.map((item, index) => index === current.index ? { ...item, ...point } : item) }
          : path),
      }))
    }
  }

  function endGesture() {
    gesture.current = null
  }

  function zoom(delta: number) {
    setView((value) => {
      const next = Math.min(5, Math.max(0.5, value.zoom + delta))
      return next === 1 ? { zoom: 1, x: 0, y: 0 } : { ...value, zoom: next }
    })
  }

  function finishPath() {
    if (drawing.length < 2) {
      toast('Add at least two points to create a path.', 'error')
      return
    }
    const id = crypto.randomUUID()
    setDraft((current) => ({
      ...current,
      paths: [...current.paths, {
        id,
        party_id: activeParty,
        name: `Path ${current.paths.length + 1}`,
        points: drawing,
      }],
    }))
    setDrawing([])
    setSelection({ kind: 'path', id })
    setTool('select')
  }

  async function save() {
    if (drawing.length) {
      toast('Finish or cancel the current path before saving.', 'error')
      return
    }
    setSaving(true)
    try {
      const saved = await run<Strategy>('put', `/plans/${plan.id}`, draft, 'Plan saved')
      const next = { ...draft, version: saved.version }
      setDraft(next)
      setBaseline(JSON.stringify(next))
    } catch {
      // The provider displays the error.
    } finally {
      setSaving(false)
    }
  }

  async function discard() {
    if (await confirm({
      title: 'Discard changes',
      message: 'Reload the latest saved version of this plan?',
      confirmLabel: 'Discard changes',
      danger: true,
    })) {
      const next = createDraft(data, plan.id)
      setDraft(next)
      setBaseline(JSON.stringify(next))
      setDrawing([])
      setSelection(null)
    }
  }

  async function changeTeam(teamId: string) {
    const nextId = teamId || null
    if (nextId === draft.raid_team_id) return
    const hasAssignments =
      draft.pins.some((pin) => pin.party_id || pin.character_id) ||
      draft.paths.some((path) => path.party_id) ||
      draft.instructions.some((item) => item.party_id) ||
      draft.steps.some((item) => item.party_id)
    if (hasAssignments && !(await confirm({
      title: 'Change raid team',
      message: 'Party assignments in this plan will be cleared. Pins and paths will remain on the map.',
      confirmLabel: 'Change team',
    }))) return

    setDraft((current) => ({
      ...current,
      raid_team_id: nextId,
      parties: data.raid_parties
        .filter((party) => party.raid_team_id === nextId)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((party) => ({ party_id: party.id, color: party.color })),
      pins: current.pins.map((pin) => ({ ...pin, party_id: null, character_id: null })),
      paths: current.paths.map((path) => ({ ...path, party_id: null })),
      instructions: current.instructions.filter((item) => !item.party_id),
      steps: current.steps.map((item) => ({ ...item, party_id: null })),
    }))
    setActiveParty(null)
    setHiddenParties([])
  }

  async function removeSelected() {
    if (!selection) return
    if (!(await confirm({
      title: selection.kind === 'pin' ? 'Delete pin' : 'Delete path',
      message: 'Remove this item from the plan? Related playback steps will also be removed.',
      confirmLabel: 'Delete',
      danger: true,
    }))) return
    setDraft((current) => ({
      ...current,
      pins: selection.kind === 'pin' ? current.pins.filter((pin) => pin.id !== selection.id) : current.pins,
      paths: selection.kind === 'path' ? current.paths.filter((path) => path.id !== selection.id) : current.paths,
      steps: current.steps.filter((item) =>
        selection.kind === 'pin' ? item.pin_id !== selection.id : item.path_id !== selection.id,
      ),
    }))
    setSelection(null)
  }

  async function startPresentation() {
    setPresenting(true)
    setTool('pan')
    setDrawing([])
    try {
      await rootRef.current?.requestFullscreen()
    } catch {
      // The fixed overlay remains available if fullscreen is unavailable.
    }
  }

  function stopPresentation() {
    setPresenting(false)
    setTool('select')
    setStepIndex(null)
    if (document.fullscreenElement) void document.exitFullscreen()
  }

  function generateSteps() {
    const generated: DraftStep[] = [
      ...[...draft.pins]
        .filter((pin) => pin.sequence !== null)
        .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
        .map((pin) => ({
          title: pin.label,
          instruction: pin.description,
          party_id: pin.party_id,
          pin_id: pin.id,
          path_id: null,
        })),
      ...draft.paths.map((path) => ({
        title: path.name,
        instruction: path.points.map((point) => point.instruction).filter(Boolean).join(' '),
        party_id: path.party_id,
        pin_id: null,
        path_id: path.id,
      })),
    ]
    if (!generated.length) {
      toast('Add numbered pins or paths to generate playback steps.', 'error')
      return
    }
    setDraft((current) => ({ ...current, steps: [...current.steps, ...generated] }))
  }

  function updatePin(id: string, values: Partial<DraftPin>) {
    setDraft((current) => ({
      ...current,
      pins: current.pins.map((pin) => pin.id === id ? { ...pin, ...values } : pin),
    }))
  }

  function setInstruction(partyId: string | null, content: string) {
    setDraft((current) => {
      const exists = current.instructions.some((item) => item.party_id === partyId)
      return {
        ...current,
        instructions: exists
          ? current.instructions.map((item) => item.party_id === partyId ? { ...item, content } : item)
          : [...current.instructions, { party_id: partyId, content }],
      }
    })
  }

  const selectedPin = selection?.kind === 'pin' ? draft.pins.find((pin) => pin.id === selection.id) : undefined
  const selectedPath = selection?.kind === 'path' ? draft.paths.find((path) => path.id === selection.id) : undefined

  const teamCharacters = data.party_members
    .filter((item) => item.raid_team_id === draft.raid_team_id)
    .map((item) => data.characters.find((character) => character.id === item.character_id))
    .filter((character) => character !== undefined)

  function partySelect(value: string | null, onChange: (value: string | null) => void, label = 'Party') {
    return (
      <Field label={label}>
        <Select value={value ?? ''} disabled={!editable} onChange={(event) => onChange(event.target.value || null)}>
          <option value="">All parties</option>
          {parties.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}
        </Select>
      </Field>
    )
  }

  const width = map.width
  const height = map.height
  const markerSize = Math.max(width, height) / 100

  return (
    <div
      ref={rootRef}
      className={presenting ? 'fixed inset-0 z-[60] flex flex-col overflow-auto bg-background p-4' : 'space-y-4'}
    >
      <div className="surface flex flex-wrap items-center justify-between gap-3 !p-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h2 className="truncate text-lg font-semibold">{map.name}</h2>
          <Select
            aria-label="Raid team"
            className="!w-auto max-w-56"
            value={draft.raid_team_id ?? ''}
            disabled={!editable}
            onChange={(event) => void changeTeam(event.target.value)}
          >
            <option value="">No raid team</option>
            {data.raid_teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </Select>
          {editable && (
            <Dropdown items={[
              { label: 'Rename map', onClick: () => onDialog('rename-map') },
              { label: 'Delete map', danger: true, onClick: onDeleteMap },
            ]} label="Map actions" />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <>
              <Badge tone={dirty ? 'warning' : 'default'}>{dirty ? 'Unsaved changes' : 'Saved'}</Badge>
              {dirty && <Button variant="ghost" size="sm" onClick={() => void discard()} disabled={saving}>Discard</Button>}
              <Button size="sm" onClick={() => void save()} disabled={!dirty || saving || conflict}>
                <Save size={15} />{saving ? 'Saving...' : 'Save'}
              </Button>
            </>
          )}
          {presenting
            ? <Button variant="secondary" size="sm" onClick={stopPresentation}><Minimize size={15} />Exit presentation</Button>
            : <Button variant="secondary" size="sm" onClick={() => void startPresentation()}><Maximize size={15} />Present</Button>}
        </div>
        <div className="flex w-full items-center gap-2 overflow-x-auto border-t border-border pt-3">
          <div role="tablist" aria-label="Strategy plans" className="flex gap-1">
            {plans.map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={item.id === plan.id}
                onClick={() => onSelectPlan(item.id)}
                className={`rounded-full px-3 py-1.5 text-xs whitespace-nowrap transition duration-200 ${
                  item.id === plan.id ? 'bg-accent/15 font-medium text-accent' : 'text-muted hover:bg-secondary/20'
                }`}
              >
                {item.name}{item.is_default ? ' · Default' : ''}
              </button>
            ))}
          </div>
          {editable && (
            <>
              <Button size="sm" variant="ghost" onClick={() => onDialog('create-plan')}><Plus size={14} />Plan</Button>
              <Dropdown
                label="Plan actions"
                items={[
                  { label: 'Rename plan', onClick: () => onDialog('rename-plan') },
                  { label: 'Duplicate plan', onClick: () => onDialog('duplicate-plan') },
                  ...(!plan.is_default ? [{
                    label: 'Set as default',
                    onClick: () => void run('patch', `/plans/${plan.id}`, { is_default: true }, 'Default plan updated').catch(() => undefined),
                  }] : []),
                  { label: 'Delete plan', danger: true, onClick: onDeletePlan },
                ]}
              />
            </>
          )}
        </div>
      </div>

      {conflict && (
        <div role="alert" className="mt-3 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          Another user saved this plan. Discard your changes to load the latest version.
        </div>
      )}

      <div className={`grid min-h-0 gap-4 ${presenting ? 'mt-4 flex-1 lg:grid-cols-[220px_minmax(0,1fr)_280px]' : 'xl:grid-cols-[240px_minmax(0,1fr)_300px]'}`}>
        <aside className="surface space-y-5 !p-4">
          {!presenting && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Maps</h3>
              {mapList}
            </section>
          )}

          {editable && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Tools</h3>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ['select', 'Select', MousePointer2],
                  ['pan', 'Pan', Hand],
                  ['pin', 'Add pin', Plus],
                  ['path', 'Draw path', Route],
                ] as const).map(([value, label, Icon]) => (
                  <Button
                    key={value}
                    size="sm"
                    variant={tool === value ? 'primary' : 'secondary'}
                    aria-pressed={tool === value}
                    onClick={() => {
                      if (value !== 'path') setDrawing([])
                      setTool(value)
                    }}
                  >
                    <Icon size={14} />{label}
                  </Button>
                ))}
              </div>
              {tool === 'pin' && (
                <div className="mt-2">
                  <Select aria-label="Pin type" value={pinType} onChange={(event) => setPinType(event.target.value as PinType)}>
                    {activePinTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </Select>
                  <p className="mt-2 text-xs text-muted">Click the map to place a pin.</p>
                </div>
              )}
              {tool === 'path' && (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-muted">Click the map to add points. {drawing.length} added.</p>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={finishPath} disabled={drawing.length < 2}>Finish path</Button>
                    <Button size="sm" variant="ghost" onClick={() => setDrawing([])}>Cancel</Button>
                  </div>
                </div>
              )}
            </section>
          )}

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Parties</h3>
              <button type="button" className="text-xs text-accent" onClick={() => { setActiveParty(null); setHiddenParties([]) }}>
                Show all
              </button>
            </div>
            {!parties.length && <p className="text-xs text-muted">Select a raid team to load its parties.</p>}
            <div className="space-y-2">
              {parties.map((party) => (
                <div key={party.id} className={`flex items-center gap-2 rounded-xl border p-2 ${activeParty === party.id ? 'border-accent bg-accent/10' : 'border-border'}`}>
                  <input
                    type="color"
                    aria-label={`${party.name} color`}
                    value={partyColor(party.id)}
                    disabled={!editable}
                    onChange={(event) => setDraft((current) => ({
                      ...current,
                      parties: [
                        ...current.parties.filter((item) => item.party_id !== party.id),
                        { party_id: party.id, color: event.target.value },
                      ],
                    }))}
                    className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left text-sm"
                    onClick={() => setActiveParty(activeParty === party.id ? null : party.id)}
                  >
                    {party.name}
                  </button>
                  <button
                    type="button"
                    aria-label={hiddenParties.includes(party.id) ? `Show ${party.name}` : `Hide ${party.name}`}
                    className="text-muted"
                    onClick={() => setHiddenParties((current) =>
                      current.includes(party.id) ? current.filter((id) => id !== party.id) : [...current, party.id],
                    )}
                  >
                    {hiddenParties.includes(party.id) ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Legend</h3>
            <div className="grid grid-cols-2 gap-x-2 gap-y-2">
              {data.guild_master_data
                .filter((item) => item.category === 'pin_type' && (item.is_active || draft.pins.some((pin) => pin.pin_type === item.value)))
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((type) => {
                  const { icon: Icon, color } = getPinStyle(type.value)
                  return (
                    <div key={type.value} className="flex items-center gap-1.5 text-xs text-muted">
                      <Icon size={14} style={{ color }} className="shrink-0" />
                      <span>{type.label}</span>
                    </div>
                  )
                })}
            </div>
          </section>
        </aside>

        <div className="min-w-0 space-y-3">
          <div
            data-map-viewport
            className={`relative overflow-hidden rounded-[18px] border border-border bg-card ${presenting ? 'h-[70vh]' : 'h-[520px] md:h-[680px]'}`}
            onPointerMove={onPointerMove}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
            onWheel={(event) => {
              if (event.ctrlKey || event.metaKey) {
                zoom(event.deltaY < 0 ? 0.2 : -0.2)
              }
            }}
          >
            <div className="absolute top-3 right-3 z-20 flex gap-1 rounded-full border border-border bg-card/95 p-1 shadow-lg">
              <Button size="icon" variant="ghost" aria-label="Zoom in" onClick={() => zoom(0.25)}><ZoomIn size={16} /></Button>
              <Button size="icon" variant="ghost" aria-label="Zoom out" onClick={() => zoom(-0.25)}><ZoomOut size={16} /></Button>
              <Button size="icon" variant="ghost" aria-label="Reset view" onClick={() => setView({ zoom: 1, x: 0, y: 0 })}><RotateCcw size={16} /></Button>
            </div>

            <div className="flex h-full w-full items-center justify-center [container-type:size]">
              <div
                ref={canvasRef}
                className={`relative shrink-0 select-none ${tool === 'pan' || !editable ? 'cursor-grab' : tool === 'pin' || tool === 'path' ? 'cursor-crosshair' : 'cursor-default'}`}
                style={{
                  aspectRatio: `${width} / ${height}`,
                  width: `min(100cqw, calc(100cqh * ${width / height}))`,
                  transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
                  touchAction: 'none',
                }}
                onPointerDown={onCanvasPointerDown}
              >
                {data.image_urls[map.image_path] && (
                  <img src={data.image_urls[map.image_path]} alt={map.name} draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
                )}
                <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${width} ${height}`} style={{ pointerEvents: 'none' }}>
                  <defs>
                    {draft.paths.map((path) => (
                      <marker
                        key={path.id}
                        id={`arrow-${path.id}`}
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="5"
                        markerHeight="5"
                        orient="auto"
                      >
                        <path d="M 0 0 L 10 5 L 0 10 z" fill={partyColor(path.party_id)} />
                      </marker>
                    ))}
                  </defs>
                  {draft.paths.filter((path) => isVisible(path.party_id)).map((path) => (
                    <g key={path.id} opacity={opacity(path.party_id, 'path', path.id)}>
                      {path.points.slice(1).map((point, index) => {
                        const previous = path.points[index]
                        return (
                          <g key={index}>
                            <line
                              x1={previous.x * width} y1={previous.y * height}
                              x2={point.x * width} y2={point.y * height}
                              stroke={partyColor(path.party_id)}
                              strokeWidth={markerSize * 0.65}
                              strokeLinecap="round"
                              markerEnd={`url(#arrow-${path.id})`}
                            />
                            <line
                              x1={previous.x * width} y1={previous.y * height}
                              x2={point.x * width} y2={point.y * height}
                              stroke="transparent"
                              strokeWidth={markerSize * 2.5}
                              style={{ pointerEvents: tool === 'select' ? 'stroke' : 'none', cursor: 'pointer' }}
                              onPointerDown={(event) => {
                                event.stopPropagation()
                                setSelection({ kind: 'path', id: path.id })
                              }}
                            />
                          </g>
                        )
                      })}
                      {path.points.map((point, index) => (
                        <g
                          key={index}
                          style={{ pointerEvents: tool === 'select' ? 'all' : 'none', cursor: editable ? 'move' : 'pointer' }}
                          onPointerDown={(event) => {
                            event.stopPropagation()
                            setSelection({ kind: 'path', id: path.id })
                            if (editable) {
                              gesture.current = { kind: 'point', pathId: path.id, index }
                              capture(event)
                            }
                          }}
                        >
                          <circle cx={point.x * width} cy={point.y * height} r={markerSize * 1.25} fill={partyColor(path.party_id)} stroke="#050608" strokeWidth={markerSize * 0.2} />
                          <text x={point.x * width} y={point.y * height} textAnchor="middle" dominantBaseline="central" fill="#050608" fontSize={markerSize * 1.3} fontWeight="700">
                            {index + 1}
                          </text>
                        </g>
                      ))}
                    </g>
                  ))}
                  {drawing.length > 0 && (
                    <g>
                      <polyline
                        points={drawing.map((point) => `${point.x * width},${point.y * height}`).join(' ')}
                        fill="none"
                        stroke={partyColor(activeParty)}
                        strokeWidth={markerSize * 0.6}
                        strokeDasharray={`${markerSize} ${markerSize * 0.6}`}
                      />
                      {drawing.map((point, index) => (
                        <circle key={index} cx={point.x * width} cy={point.y * height} r={markerSize} fill={partyColor(activeParty)} />
                      ))}
                    </g>
                  )}
                </svg>

                {draft.pins.filter((pin) => isVisible(pin.party_id)).map((pin) => {
                  const { icon: Icon, color } = getPinStyle(pin.pin_type)
                  return (
                    <button
                      key={pin.id}
                      type="button"
                      aria-label={`${masterLabel('pin_type', pin.pin_type)}: ${pin.label}`}
                      title={pin.label}
                      className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${
                        tool === 'pin' || tool === 'path' || tool === 'pan' ? 'pointer-events-none' : ''
                      }`}
                      style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%`, opacity: opacity(pin.party_id, 'pin', pin.id) }}
                      onPointerDown={(event) => {
                        event.stopPropagation()
                        setSelection({ kind: 'pin', id: pin.id })
                        if (editable) {
                          gesture.current = { kind: 'pin', id: pin.id }
                          capture(event)
                        }
                      }}
                    >
                      <span
                        className={`relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-[#050608] shadow-lg ${
                          selectedPin?.id === pin.id ? 'ring-4 ring-black/40' : ''
                        }`}
                        style={{ background: pin.color ?? color }}
                      >
                        <Icon size={16} />
                        {pin.sequence !== null && (
                          <span className="absolute -top-2 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-black px-1 text-[10px] font-semibold text-white">
                            {pin.sequence}
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] whitespace-nowrap text-white">{pin.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="surface !p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {step ? `Step ${(stepIndex ?? 0) + 1} of ${draft.steps.length}: ${step.title}` : 'Step-by-step playback'}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {step
                    ? `${partyName(step.party_id)}${step.instruction ? ` — ${step.instruction}` : ''}`
                    : draft.steps.length ? `${draft.steps.length} steps available` : 'No playback steps yet.'}
                </p>
              </div>
              <div className="flex gap-2">
                {stepIndex !== null && <Button size="sm" variant="ghost" onClick={() => setStepIndex(null)}>Stop</Button>}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={stepIndex === null || stepIndex <= 0}
                  onClick={() => setStepIndex((index) => Math.max(0, (index ?? 0) - 1))}
                >
                  <ChevronLeft size={15} />Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!draft.steps.length || (stepIndex !== null && stepIndex >= draft.steps.length - 1)}
                  onClick={() => setStepIndex((index) => index === null ? 0 : Math.min(draft.steps.length - 1, index + 1))}
                >
                  {stepIndex === null ? 'Start' : 'Next'}<ChevronRight size={15} />
                </Button>
              </div>
            </div>
          </div>
        </div>

        <aside className="surface space-y-5 !p-4">
          {selectedPin && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Pin details</h3>
                {editable && <Button size="icon" variant="ghost" aria-label="Delete pin" onClick={() => void removeSelected()}><Trash2 size={15} /></Button>}
              </div>
              <fieldset disabled={!editable} className="space-y-3">
                <Field label="Label">
                  <Input value={selectedPin.label} maxLength={100} onChange={(event) => updatePin(selectedPin.id, { label: event.target.value })} />
                </Field>
                <Field label="Type">
                  <Select value={selectedPin.pin_type} onChange={(event) => updatePin(selectedPin.id, { pin_type: event.target.value as PinType })}>
                    {options('pin_type', selectedPin.pin_type).map((type) => (
                      <option key={type.value} value={type.value}>{type.label}{type.is_active ? '' : ' (inactive)'}</option>
                    ))}
                  </Select>
                </Field>
                {partySelect(selectedPin.party_id, (value) => updatePin(selectedPin.id, { party_id: value }))}
                <Field label="Assigned member">
                  <Select
                    value={selectedPin.character_id ?? ''}
                    onChange={(event) => updatePin(selectedPin.id, { character_id: event.target.value || null })}
                  >
                    <option value="">Unassigned</option>
                    {teamCharacters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}
                    {selectedPin.character_id && !teamCharacters.some((character) => character.id === selectedPin.character_id) && (
                      <option value={selectedPin.character_id}>
                        {data.characters.find((character) => character.id === selectedPin.character_id)?.name ?? 'Assigned member'}
                      </option>
                    )}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Sequence">
                    <Input
                      type="number"
                      min={1}
                      value={selectedPin.sequence ?? ''}
                      onChange={(event) => updatePin(selectedPin.id, {
                        sequence: event.target.value ? Math.max(1, Math.floor(Number(event.target.value))) : null,
                      })}
                    />
                  </Field>
                  <Field label="Custom color">
                    <div className="flex gap-1">
                      <Input
                        type="color"
                        value={selectedPin.color ?? getPinStyle(selectedPin.pin_type).color}
                        onChange={(event) => updatePin(selectedPin.id, { color: event.target.value })}
                      />
                      {selectedPin.color && (
                        <Button size="icon" variant="ghost" aria-label="Reset pin color" onClick={() => updatePin(selectedPin.id, { color: null })}>
                          <RotateCcw size={14} />
                        </Button>
                      )}
                    </div>
                  </Field>
                </div>
                <Field label="Description / instructions">
                  <Textarea value={selectedPin.description} onChange={(event) => updatePin(selectedPin.id, { description: event.target.value })} />
                </Field>
              </fieldset>
            </section>
          )}

          {selectedPath && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Path details</h3>
                {editable && <Button size="icon" variant="ghost" aria-label="Delete path" onClick={() => void removeSelected()}><Trash2 size={15} /></Button>}
              </div>
              <fieldset disabled={!editable} className="space-y-3">
                <Field label="Name">
                  <Input
                    value={selectedPath.name}
                    maxLength={100}
                    onChange={(event) => setDraft((current) => ({
                      ...current,
                      paths: current.paths.map((path) => path.id === selectedPath.id ? { ...path, name: event.target.value } : path),
                    }))}
                  />
                </Field>
                {partySelect(selectedPath.party_id, (value) => setDraft((current) => ({
                  ...current,
                  paths: current.paths.map((path) => path.id === selectedPath.id ? { ...path, party_id: value } : path),
                })))}
                {selectedPath.points.map((point, index) => (
                  <div key={index} className="flex items-end gap-1">
                    <Field label={`Point ${index + 1}`} className="flex-1">
                      <Input
                        value={point.instruction}
                        placeholder="Instructions for this point"
                        onChange={(event) => setDraft((current) => ({
                          ...current,
                          paths: current.paths.map((path) => path.id === selectedPath.id
                            ? { ...path, points: path.points.map((item, i) => i === index ? { ...item, instruction: event.target.value } : item) }
                            : path),
                        }))}
                      />
                    </Field>
                    {editable && selectedPath.points.length > 2 && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove point ${index + 1}`}
                        onClick={() => setDraft((current) => ({
                          ...current,
                          paths: current.paths.map((path) => path.id === selectedPath.id
                            ? { ...path, points: path.points.filter((_, i) => i !== index) }
                            : path),
                        }))}
                      >
                        <Trash2 size={14} />
                      </Button>
                    )}
                  </div>
                ))}
              </fieldset>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold">{activeParty ? partyName(activeParty) : 'Party composition'}</h3>
            {!draft.raid_team_id && <p className="text-xs text-muted">No raid team selected.</p>}
            <div className="space-y-3">
              {parties.filter((party) => !activeParty || party.id === activeParty).map((party) => (
                <div key={party.id}>
                  {!activeParty && (
                    <p className="mb-1.5 flex items-center gap-2 text-xs font-medium">
                      <span className="h-2 w-2 rounded-full" style={{ background: partyColor(party.id) }} />
                      {party.name}
                    </p>
                  )}
                  <div className="space-y-1.5">
                    {data.party_members
                      .filter((item) => item.party_id === party.id)
                      .sort((a, b) => a.slot_index - b.slot_index)
                      .map((item) => {
                        const character = data.characters.find((entry) => entry.id === item.character_id)
                        if (!character) return null
                        return (
                          <div key={item.id} className="flex items-center gap-2">
                            <Avatar name={character.name} />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium">{character.name}</p>
                              <p className="text-xs text-muted">{masterLabel('job', character.job)} · {masterLabel('combat_role', character.role)}</p>
                            </div>
                          </div>
                        )
                      })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Instructions</h3>
            <Field label="General instructions">
              <Textarea
                disabled={!editable}
                value={draft.instructions.find((item) => item.party_id === null)?.content ?? ''}
                onChange={(event) => setInstruction(null, event.target.value)}
              />
            </Field>
            {parties.filter((party) => !activeParty || party.id === activeParty).map((party) => (
              <Field key={party.id} label={party.name}>
                <Textarea
                  rows={2}
                  disabled={!editable}
                  value={draft.instructions.find((item) => item.party_id === party.id)?.content ?? ''}
                  onChange={(event) => setInstruction(party.id, event.target.value)}
                />
              </Field>
            ))}
            <Field label="Notes">
              <Textarea
                disabled={!editable}
                value={draft.notes}
                onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
              />
            </Field>
          </section>

          {!presenting && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Playback steps</h3>
              {draft.steps.map((item, index) => (
                <details key={index} className="rounded-xl border border-border p-2">
                  <summary className="cursor-pointer text-xs">{index + 1}. {item.title}</summary>
                  <fieldset disabled={!editable} className="mt-3 space-y-2">
                    <Field label="Title">
                      <Input
                        value={item.title}
                        onChange={(event) => setDraft((current) => ({
                          ...current,
                          steps: current.steps.map((entry, i) => i === index ? { ...entry, title: event.target.value } : entry),
                        }))}
                      />
                    </Field>
                    <Field label="Instruction">
                      <Textarea
                        rows={2}
                        value={item.instruction}
                        onChange={(event) => setDraft((current) => ({
                          ...current,
                          steps: current.steps.map((entry, i) => i === index ? { ...entry, instruction: event.target.value } : entry),
                        }))}
                      />
                    </Field>
                    {partySelect(item.party_id, (value) => setDraft((current) => ({
                      ...current,
                      steps: current.steps.map((entry, i) => i === index ? { ...entry, party_id: value } : entry),
                    })))}
                    <Field label="Linked pin or path">
                      <Select
                        value={item.pin_id ? `pin:${item.pin_id}` : item.path_id ? `path:${item.path_id}` : ''}
                        onChange={(event) => {
                          const [kind, id] = event.target.value.split(':')
                          setDraft((current) => ({
                            ...current,
                            steps: current.steps.map((entry, i) => i === index
                              ? { ...entry, pin_id: kind === 'pin' ? id : null, path_id: kind === 'path' ? id : null }
                              : entry),
                          }))
                        }}
                      >
                        <option value="">None</option>
                        {draft.pins.map((pin) => <option key={pin.id} value={`pin:${pin.id}`}>Pin: {pin.label}</option>)}
                        {draft.paths.map((path) => <option key={path.id} value={`path:${path.id}`}>Path: {path.name}</option>)}
                      </Select>
                    </Field>
                    {editable && (
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={index === 0}
                          onClick={() => setDraft((current) => {
                            const steps = [...current.steps]
                            ;[steps[index - 1], steps[index]] = [steps[index], steps[index - 1]]
                            return { ...current, steps }
                          })}
                        >Move up</Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={index === draft.steps.length - 1}
                          onClick={() => setDraft((current) => {
                            const steps = [...current.steps]
                            ;[steps[index + 1], steps[index]] = [steps[index], steps[index + 1]]
                            return { ...current, steps }
                          })}
                        >Move down</Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            if (await confirm({ title: 'Delete step', message: 'Remove this playback step?', danger: true, confirmLabel: 'Delete' })) {
                              setDraft((current) => ({ ...current, steps: current.steps.filter((_, i) => i !== index) }))
                              setStepIndex(null)
                            }
                          }}
                        >Delete</Button>
                      </div>
                    )}
                  </fieldset>
                </details>
              ))}
              {editable && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setDraft((current) => ({
                      ...current,
                      steps: [...current.steps, {
                        title: `Step ${current.steps.length + 1}`,
                        instruction: '',
                        party_id: activeParty,
                        pin_id: selectedPin?.id ?? null,
                        path_id: selectedPath?.id ?? null,
                      }],
                    }))}
                  ><Plus size={14} />Add step</Button>
                  <Button size="sm" variant="ghost" onClick={generateSteps}>Generate steps</Button>
                </div>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
