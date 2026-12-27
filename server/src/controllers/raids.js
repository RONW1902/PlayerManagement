import { z } from 'zod'
import { fail } from '../config.js'
import { act } from '../auth.js'
import { can } from '../permissions.js'
import { partyColors } from '../seed-data.js'
import { color, id, optionalText, parse, text } from '../validation.js'

export const createTeam = (req, res) => {
  const body = parse(z.object({
    name: text(100),
    description: optionalText(1000).default(''),
  }), req.body)
  return act(req, res, 'raids', (tx, actor) => {
    const team = tx.insert('raid_teams', body)
    tx.insert('raid_parties', {
      raid_team_id: team.id,
      name: 'Party 1',
      color: partyColors[0],
      sort_order: 0,
    })
    tx.log(actor.id, `Created raid team ${team.name}`)
    return team
  })
}

export const updateTeam = (req, res) => {
  const body = parse(z.object({
    name: text(100).optional(),
    description: optionalText(1000).optional(),
    is_active: z.boolean().optional(),
  }), req.body)
  return act(req, res, 'raids', (tx, actor) => {
    const team = tx.update('raid_teams', req.params.id, body)
    tx.log(actor.id, `Updated raid team ${team.name}`)
    return team
  })
}

export const deleteTeam = (req, res) =>
  act(req, res, 'raids', (tx, actor) => {
    const team = tx.get('raid_teams', req.params.id)
    tx.remove('raid_teams', team.id)
    tx.log(actor.id, `Deleted raid team ${team.name}`)
  })

export const createParty = (req, res) => {
  const body = parse(z.object({ name: text(100).optional() }), req.body ?? {})
  return act(req, res, 'raids', (tx, actor) => {
    const team = tx.get('raid_teams', req.params.id)
    const parties = tx.list('raid_parties').filter((item) => item.raid_team_id === team.id)
    const order = parties.reduce((max, item) => Math.max(max, item.sort_order + 1), 0)
    const party = tx.insert('raid_parties', {
      raid_team_id: team.id,
      name: body.name ?? `Party ${parties.length + 1}`,
      color: partyColors[parties.length % partyColors.length],
      sort_order: order,
    })
    tx.log(actor.id, `Added ${party.name} to ${team.name}`)
    return party
  })
}

export const updateParty = (req, res) => {
  const body = parse(z.object({
    name: text(100).optional(),
    color: color.optional(),
  }), req.body)
  return act(req, res, 'raids', (tx) => tx.update('raid_parties', req.params.id, body))
}

export const deleteParty = (req, res) =>
  act(req, res, 'raids', (tx, actor) => {
    const party = tx.get('raid_parties', req.params.id)
    tx.remove('raid_parties', party.id)
    tx.log(actor.id, `Removed ${party.name} from a raid team`)
  })

export const assignCharacter = (req, res) => {
  const body = parse(z.object({
    character_id: id,
    party_id: id,
    slot_index: z.number().int().min(1).max(5),
  }), req.body)

  return act(req, res, 'view_raids', (tx, actor) => {
    const team = tx.get('raid_teams', req.params.id)
    const party = tx.get('raid_parties', body.party_id)
    const character = tx.get('characters', body.character_id)
    if (party.raid_team_id !== team.id) fail(400, 'This party belongs to another raid team')

    const assignments = tx.list('party_members').filter((item) => item.raid_team_id === team.id)
    const source = assignments.find((item) => item.character_id === character.id)
    const target = assignments.find(
      (item) => item.party_id === party.id && item.slot_index === body.slot_index,
    )

    if (!can(tx, actor, 'raids')) {
      if (character.member_id !== actor.id || source || target) {
        fail(403, 'You can only join an empty slot with your own character')
      }
    }

    if (target?.character_id === character.id) return { ok: true }

    if (source) tx.remove('party_members', source.id)
    if (target) tx.remove('party_members', target.id)

    tx.insert('party_members', {
      raid_team_id: team.id,
      party_id: party.id,
      character_id: character.id,
      slot_index: body.slot_index,
    })
    if (source && target) {
      tx.insert('party_members', {
        raid_team_id: team.id,
        party_id: source.party_id,
        character_id: target.character_id,
        slot_index: source.slot_index,
      })
    }
    return { ok: true }
  })
}

export const removeCharacter = (req, res) =>
  act(req, res, 'view_raids', (tx, actor) => {
    const team = tx.get('raid_teams', req.params.id)
    const character = tx.get('characters', req.params.characterId)
    if (!can(tx, actor, 'raids') && character.member_id !== actor.id) {
      fail(403, 'You can only remove your own character')
    }
    const assignment = tx.list('party_members').find(
      (item) => item.raid_team_id === team.id && item.character_id === character.id,
    )
    if (!assignment) fail(404, 'Character is not assigned to this raid team')
    tx.remove('party_members', assignment.id)
  })
