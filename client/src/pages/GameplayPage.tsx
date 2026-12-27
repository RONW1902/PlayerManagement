import { useState, type FormEvent } from 'react'
import { Map as MapIcon, Plus, Upload } from 'lucide-react'
import { useGuild } from '../context/GuildProvider.tsx'
import { useFeedback } from '../components/ToastProvider.tsx'
import { Button, Card, EmptyState, Field, FileUpload, Input, Modal, PageHeader } from '../components/ui/index.ts'
import { imagePayload } from '../components/ui/FileUpload.tsx'
import { PlanEditor } from '../components/gameplay/PlanEditor.tsx'
import type { GameMap, ImageUpload, Strategy } from '../types/guild.ts'

type NameDialog =
  | { kind: 'upload' }
  | { kind: 'rename-map' }
  | { kind: 'create-plan' }
  | { kind: 'rename-plan' }
  | { kind: 'duplicate-plan' }

export default function GameplayPage() {
  const { data, can, run } = useGuild()
  const { confirm } = useFeedback()
  const editable = can('gameplay')
  const maps = [...data.gameplay_maps].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const [mapId, setMapId] = useState('')
  const [planId, setPlanId] = useState('')
  const [dirty, setDirty] = useState(false)
  const [dialog, setDialog] = useState<NameDialog | null>(null)
  const [name, setName] = useState('')
  const [image, setImage] = useState<ImageUpload | null>(null)
  const [busy, setBusy] = useState(false)

  const map = maps.find((item) => item.id === mapId) ?? maps[0]
  const plans = map
    ? data.gameplay_strategies
        .filter((plan) => plan.map_id === map.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
    : []
  const plan = plans.find((item) => item.id === planId) ?? plans.find((item) => item.is_default) ?? plans[0]

  async function leavePlan() {
    if (!dirty) return true
    const accepted = await confirm({
      title: 'Discard unsaved changes?',
      message: 'The current plan has unsaved changes that will be lost.',
      confirmLabel: 'Discard changes',
      danger: true,
    })
    if (accepted) setDirty(false)
    return accepted
  }

  async function selectMap(id: string) {
    if (id === map?.id || !(await leavePlan())) return
    setMapId(id)
    setPlanId('')
  }

  async function selectPlan(id: string) {
    if (id === plan?.id || !(await leavePlan())) return
    setPlanId(id)
  }

  function openDialog(kind: NameDialog['kind']) {
    setDialog({ kind })
    setImage(null)
    if (kind === 'rename-map') setName(map?.name ?? '')
    else if (kind === 'rename-plan') setName(plan?.name ?? '')
    else if (kind === 'duplicate-plan') setName(`${plan?.name.slice(0, 90) ?? 'Plan'} (copy)`)
    else if (kind === 'create-plan') {
      const letter = String.fromCharCode(65 + Math.min(plans.length, 25))
      setName(`Plan ${letter}`)
    } else setName('')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!dialog) return
    setBusy(true)
    try {
      if (dialog.kind === 'upload') {
        if (!image) return
        if (!(await leavePlan())) return
        const created = await run<GameMap>('post', '/maps', { name, image: imagePayload(image) }, 'Map uploaded')
        setMapId(created.id)
        setPlanId('')
      } else if (dialog.kind === 'rename-map' && map) {
        await run('patch', `/maps/${map.id}`, { name }, 'Map renamed')
      } else if (dialog.kind === 'rename-plan' && plan) {
        await run('patch', `/plans/${plan.id}`, { name }, 'Plan renamed')
      } else if (dialog.kind === 'create-plan' && map) {
        if (!(await leavePlan())) return
        const created = await run<Strategy>('post', `/maps/${map.id}/plans`, {
          name, raid_team_id: plan?.raid_team_id ?? null,
        }, 'Plan created')
        setPlanId(created.id)
      } else if (dialog.kind === 'duplicate-plan' && plan) {
        if (!(await leavePlan())) return
        const created = await run<Strategy>('post', `/plans/${plan.id}/duplicate`, { name }, 'Plan duplicated')
        setPlanId(created.id)
      }
      setDialog(null)
    } catch {
      // The provider displays the error.
    } finally {
      setBusy(false)
    }
  }

  async function deleteMap() {
    if (!map) return
    if (await confirm({
      title: 'Delete map',
      message: `Delete ${map.name} and all of its plans?`,
      confirmLabel: 'Delete map',
      danger: true,
    })) {
      try {
        await run('delete', `/maps/${map.id}`, undefined, 'Map deleted')
        setMapId('')
        setPlanId('')
        setDirty(false)
      } catch {
        // The provider displays the error.
      }
    }
  }

  async function deletePlan() {
    if (!plan) return
    if (await confirm({
      title: 'Delete plan',
      message: `Delete ${plan.name} and all of its pins and paths?`,
      confirmLabel: 'Delete plan',
      danger: true,
    })) {
      try {
        await run('delete', `/plans/${plan.id}`, undefined, 'Plan deleted')
        setPlanId('')
        setDirty(false)
      } catch {
        // The provider displays the error.
      }
    }
  }

  const mapList = (
    <div className="space-y-2">
      {maps.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => void selectMap(item.id)}
          className={`flex w-full items-center gap-2 rounded-xl border p-2 text-left text-sm transition duration-200 ${
            map?.id === item.id ? 'border-accent bg-accent/10 text-accent' : 'border-border hover:border-accent/40'
          }`}
        >
          {data.image_urls[item.image_path]
            ? <img src={data.image_urls[item.image_path]} alt="" className="h-9 w-12 rounded-md object-cover" />
            : <MapIcon size={18} />}
          <span className="truncate">{item.name}</span>
        </button>
      ))}
      {editable && (
        <button
          type="button"
          onClick={() => openDialog('upload')}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-secondary p-3 text-sm text-muted transition duration-200 hover:border-accent hover:text-accent"
        >
          <Upload size={15} /> Upload map
        </button>
      )}
    </div>
  )

  return (
    <>
      <PageHeader title="Gameplay" description="Plan raid tactics, coordinate parties, and present strategies to your guild." />
      {map && plan ? (
        <PlanEditor
          key={plan.id}
          map={map}
          plan={plan}
          plans={plans}
          mapList={mapList}
          onDirtyChange={setDirty}
          onSelectPlan={(id) => void selectPlan(id)}
          onDialog={openDialog}
          onDeleteMap={() => void deleteMap()}
          onDeletePlan={() => void deletePlan()}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
          <Card>{mapList}</Card>
          <EmptyState
            title={map ? 'No plans for this map' : 'No maps yet'}
            description={map ? 'Create a plan to start placing pins and drawing routes.' : 'Upload a game map to start planning raid strategies.'}
            action={editable && map
              ? <Button onClick={() => openDialog('create-plan')}><Plus size={16} />Create plan</Button>
              : undefined}
          />
        </div>
      )}

      {dialog && (
        <Modal
          title={{
            upload: 'Upload map',
            'rename-map': 'Rename map',
            'create-plan': 'Create plan',
            'rename-plan': 'Rename plan',
            'duplicate-plan': 'Duplicate plan',
          }[dialog.kind]}
          onClose={() => setDialog(null)}
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="Name">
              <Input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            {dialog.kind === 'upload' && (
              <Field label="Map image">
                <FileUpload value={image} onChange={setImage} required />
              </Field>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button>
              <Button type="submit" disabled={busy || (dialog.kind === 'upload' && !image)}>
                {busy ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
