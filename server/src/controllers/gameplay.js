import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { fail } from '../config.js'
import { act, currentMember } from '../auth.js'
import { readGuild } from '../models/guild.js'
import { clearPlan, writePlan } from '../models/gameplay.js'
import { deleteImage, imageSchema, saveImage } from '../images.js'
import { requirePermission, validateMaster } from '../permissions.js'
import { color, coordinate, id, masterValue, optionalText, parse, text } from '../validation.js'

const optionalId = z.string().uuid().nullable().default(null)

const planSchema = z.object({
  version: z.number().int().positive(),
  raid_team_id: optionalId,
  notes: optionalText(5000),
  parties: z.array(z.object({ party_id: id, color })).max(100),
  pins: z.array(z.object({
    id,
    pin_type: masterValue,
    label: text(100),
    party_id: optionalId,
    description: optionalText(2000),
    character_id: optionalId,
    sequence: z.number().int().positive().nullable().default(null),
    color: color.nullable().default(null),
    x: coordinate,
    y: coordinate,
  })).max(500),
  paths: z.array(z.object({
    id,
    party_id: optionalId,
    name: text(100),
    points: z.array(z.object({
      x: coordinate,
      y: coordinate,
      instruction: optionalText(1000),
    })).min(2).max(200),
  })).max(100),
  instructions: z.array(z.object({
    party_id: optionalId,
    content: optionalText(3000),
  })).max(100),
  steps: z.array(z.object({
    title: text(150),
    instruction: optionalText(2000),
    party_id: optionalId,
    pin_id: optionalId,
    path_id: optionalId,
  })).max(300),
})

async function authorizeUpload(req) {
  const tx = await readGuild(req.guildId)
  requirePermission(tx, currentMember(tx, req), 'gameplay')
  return tx
}

export const uploadMap = async (req, res) => {
  const body = parse(z.object({ name: text(100), image: imageSchema }), req.body)
  await authorizeUpload(req)
  const image = await saveImage(req.guildId, body.image)
  try {
    await act(req, res, 'gameplay', (tx, actor) => {
      const map = tx.insert('gameplay_maps', { name: body.name, ...image })
      tx.insert('gameplay_strategies', {
        map_id: map.id,
        name: 'Plan A - Primary',
        is_default: true,
      })
      tx.log(actor.id, `Uploaded map ${map.name}`)
      return map
    })
  } catch (error) {
    await deleteImage(image.image_path)
    throw error
  }
}

export const updateMap = (req, res) => {
  const body = parse(z.object({ name: text(100) }), req.body)
  return act(req, res, 'gameplay', (tx, actor) => {
    const map = tx.update('gameplay_maps', req.params.id, body)
    tx.log(actor.id, `Renamed map to ${map.name}`)
    return map
  })
}

export const deleteMap = async (req, res) => {
  let imagePath = null
  await act(req, { json() {} }, 'gameplay', (tx, actor) => {
    const map = tx.get('gameplay_maps', req.params.id)
    imagePath = map.image_path
    tx.remove('gameplay_maps', map.id)
    tx.log(actor.id, `Deleted map ${map.name}`)
  })
  await deleteImage(imagePath)
  res.json({ ok: true })
}

export const createPlan = (req, res) => {
  const body = parse(z.object({
    name: text(100),
    raid_team_id: optionalId,
  }), req.body)
  return act(req, res, 'gameplay', (tx, actor) => {
    const map = tx.get('gameplay_maps', req.params.id)
    if (body.raid_team_id) tx.get('raid_teams', body.raid_team_id)
    const existing = tx.list('gameplay_strategies').filter((item) => item.map_id === map.id)
    const plan = tx.insert('gameplay_strategies', {
      map_id: map.id,
      name: body.name,
      raid_team_id: body.raid_team_id,
      is_default: existing.length === 0,
    })
    if (body.raid_team_id) {
      for (const party of tx.list('raid_parties').filter((item) => item.raid_team_id === body.raid_team_id)) {
        tx.insert('gameplay_strategy_parties', {
          strategy_id: plan.id,
          party_id: party.id,
          color: party.color,
        })
      }
    }
    tx.log(actor.id, `Created ${plan.name} for ${map.name}`)
    return plan
  })
}

export const updatePlan = (req, res) => {
  const body = parse(z.object({
    name: text(100).optional(),
    is_default: z.literal(true).optional(),
  }), req.body)
  return act(req, res, 'gameplay', (tx, actor) => {
    const plan = tx.get('gameplay_strategies', req.params.id)
    if (body.is_default) {
      for (const other of tx.list('gameplay_strategies')) {
        if (other.map_id === plan.map_id && other.id !== plan.id && other.is_default) {
          tx.update('gameplay_strategies', other.id, { is_default: false })
        }
      }
    }
    const updated = tx.update('gameplay_strategies', plan.id, body)
    tx.log(actor.id, `Updated strategy ${updated.name}`)
    return updated
  })
}

export const deletePlan = (req, res) =>
  act(req, res, 'gameplay', (tx, actor) => {
    const plan = tx.get('gameplay_strategies', req.params.id)
    tx.remove('gameplay_strategies', plan.id)
    if (plan.is_default) {
      const next = tx.list('gameplay_strategies').find((item) => item.map_id === plan.map_id)
      if (next) tx.update('gameplay_strategies', next.id, { is_default: true })
    }
    tx.log(actor.id, `Deleted strategy ${plan.name}`)
  })

export const savePlan = (req, res) => {
  const body = parse(planSchema, req.body)
  return act(req, res, 'gameplay', (tx, actor) => {
    const plan = tx.get('gameplay_strategies', req.params.id)
    if (plan.version !== body.version) {
      fail(409, 'This plan was changed by another user. Reload the plan before saving again.')
    }
    if (body.raid_team_id) tx.get('raid_teams', body.raid_team_id)

    const allowedParties = new Set(
      tx.list('raid_parties')
        .filter((party) => party.raid_team_id === body.raid_team_id)
        .map((party) => party.id),
    )
    const references = [
      ...body.parties.map((item) => item.party_id),
      ...body.pins.map((item) => item.party_id),
      ...body.paths.map((item) => item.party_id),
      ...body.instructions.map((item) => item.party_id),
      ...body.steps.map((item) => item.party_id),
    ]
    for (const partyId of references) {
      if (partyId && !allowedParties.has(partyId)) {
        fail(400, 'A referenced party does not belong to the selected raid team')
      }
    }
    if (new Set(body.parties.map((item) => item.party_id)).size !== body.parties.length) {
      fail(400, 'Each party can only be assigned once')
    }

    for (const pin of body.pins) {
      if (pin.character_id) tx.get('characters', pin.character_id)
      const previous = tx.find('gameplay_pins', pin.id)
      validateMaster(
        tx, 'pin_type', pin.pin_type,
        previous?.strategy_id === plan.id ? previous.pin_type : undefined,
      )
    }

    const pinIds = new Set(body.pins.map((pin) => pin.id))
    const pathIds = new Set(body.paths.map((path) => path.id))
    if (pinIds.size !== body.pins.length || pathIds.size !== body.paths.length) {
      fail(400, 'Duplicate pin or path identifier')
    }
    for (const pin of tx.list('gameplay_pins')) {
      if (pinIds.has(pin.id) && pin.strategy_id !== plan.id) fail(400, 'Pin belongs to another plan')
    }
    for (const path of tx.list('gameplay_movement_paths')) {
      if (pathIds.has(path.id) && path.strategy_id !== plan.id) fail(400, 'Path belongs to another plan')
    }
    for (const step of body.steps) {
      if (step.pin_id && !pinIds.has(step.pin_id)) fail(400, 'Step references a missing pin')
      if (step.path_id && !pathIds.has(step.path_id)) fail(400, 'Step references a missing path')
    }

    clearPlan(tx, plan.id)
    writePlan(tx, plan.id, body)
    const updated = tx.update('gameplay_strategies', plan.id, {
      raid_team_id: body.raid_team_id,
      notes: body.notes,
      version: plan.version + 1,
    })
    tx.log(actor.id, `Saved strategy ${plan.name}`)
    return updated
  })
}

export const duplicatePlan = (req, res) => {
  const body = parse(z.object({ name: text(100).optional() }), req.body ?? {})
  return act(req, res, 'gameplay', (tx, actor) => {
    const source = tx.get('gameplay_strategies', req.params.id)
    const copy = tx.insert('gameplay_strategies', {
      map_id: source.map_id,
      name: body.name ?? `${source.name.slice(0, 90)} (copy)`,
      raid_team_id: source.raid_team_id,
      is_default: false,
      notes: source.notes,
    })
    const own = (table) => tx.list(table).filter((item) => item.strategy_id === source.id)
    const pinMap = new Map(own('gameplay_pins').map((pin) => [pin.id, randomUUID()]))
    const pathMap = new Map(own('gameplay_movement_paths').map((path) => [path.id, randomUUID()]))

    writePlan(tx, copy.id, {
      parties: own('gameplay_strategy_parties').map(({ party_id, color: partyColor }) => ({
        party_id, color: partyColor,
      })),
      pins: own('gameplay_pins').map((pin) => ({
        id: pinMap.get(pin.id),
        pin_type: pin.pin_type,
        label: pin.label,
        party_id: pin.party_id,
        description: pin.description,
        character_id: pin.character_id,
        sequence: pin.sequence,
        color: pin.color,
        x: pin.x,
        y: pin.y,
      })),
      paths: [...own('gameplay_movement_paths')]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((path) => ({
          id: pathMap.get(path.id),
          party_id: path.party_id,
          name: path.name,
          points: own('gameplay_movement_points')
            .filter((point) => point.path_id === path.id)
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(({ x, y, instruction }) => ({ x, y, instruction })),
        })),
      instructions: own('gameplay_instructions').map(({ party_id, content }) => ({ party_id, content })),
      steps: [...own('gameplay_strategy_steps')]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((step) => ({
          title: step.title,
          instruction: step.instruction,
          party_id: step.party_id,
          pin_id: step.pin_id ? pinMap.get(step.pin_id) ?? null : null,
          path_id: step.path_id ? pathMap.get(step.path_id) ?? null : null,
        })),
    })
    tx.log(actor.id, `Duplicated strategy ${source.name}`)
    return copy
  })
}
