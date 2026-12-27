import { z } from 'zod'
import { demoMode, fail, supabase } from '../config.js'
import { check, demo, effectiveBidStatus, readGuild } from '../models/guild.js'
import { act, currentMember, profileSchema } from '../auth.js'
import { getImageUrls } from '../images.js'
import { can, memberPermissions, rankLevel, requirePermission, validateMaster, validateRank } from '../permissions.js'
import { modules, viewPermissions } from '../defaults.js'
import { id, masterValue, optionalText, parse, rank, role, text, username } from '../validation.js'

const moduleTables = {
  raids: ['raid_teams', 'raid_parties', 'party_members'],
  gameplay: [
    'gameplay_maps', 'gameplay_strategies', 'gameplay_strategy_parties', 'gameplay_pins',
    'gameplay_movement_paths', 'gameplay_movement_points', 'gameplay_strategy_steps', 'gameplay_instructions',
  ],
  announcements: ['announcements'],
  bidding: ['bidding_reservations', 'bids', 'bidding_entries'],
  events: ['events', 'event_participants'],
  forum: ['forum_topics', 'forum_replies'],
  suggestions: ['suggestions'],
}

export const getAdminData = async (req, res) => {
  const guildId = parse(id, req.params.id)
  req.guildId = guildId
  req.adminView = true
  return getData(req, res)
}

export const getData = async (req, res) => {
  const tx = await readGuild(req.guildId)
  if (req.adminView && !tx.data.guilds?.length) fail(404, 'Guild not found')
  // Use leader visibility internally while returning only viewing permissions.
  const member = req.adminView
    ? { id: 'super-admin', guild_rank: 'guild_master' }
    : currentMember(tx, req)
  const data = { ...tx.data }
  delete data.users
  delete data.guilds
  data.invitations = member.guild_rank === 'guild_master'
    ? tx.list('invitations')
        .map((item) => {
          const safe = { ...item }
          delete safe.token_hash
          return safe
        })
    : []
  for (const [module, names] of Object.entries(moduleTables)) {
    if (!can(tx, member, `view_${module}`)) {
      for (const name of names) data[name] = []
    }
  }

  // Gameplay plans and events can reference raid teams.
  if (!can(tx, member, 'view_raids') && (can(tx, member, 'view_gameplay') || can(tx, member, 'view_events'))) {
    data.raid_teams = tx.list('raid_teams').map((team) => ({ ...team, description: '' }))
    if (can(tx, member, 'view_gameplay')) {
      data.raid_parties = tx.list('raid_parties')
    }
  }

  if (!can(tx, member, 'view_members')) {
    data.guild_members = tx.list('guild_members').map((item) =>
      item.id === member.id ? item : { ...item, discord: '', is_online: false },
    )
    data.characters = tx.list('characters').map((item) =>
      item.member_id === member.id ? item : { ...item, bio: '' },
    )
  }

  data.bidding_reservations = data.bidding_reservations.map((item) => ({
    ...item,
    status: effectiveBidStatus(item),
  }))
  data.activity_logs = modules.every((module) => can(tx, member, `view_${module}`))
    ? [...tx.list('activity_logs')]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 50)
    : []

  let guilds = [{ id: tx.guildId, name: tx.data.guilds[0].name }]
  if (req.adminView) {
    if (demoMode) {
      guilds = [...demo.guilds.values()].map((item) => ({ id: item.guilds[0].id, name: item.guilds[0].name }))
    } else {
      guilds = []
      for (let offset = 0; ; offset += 1000) {
        const page = check(await supabase.from('guilds').select('id, name').order('id').range(offset, offset + 999))
        guilds.push(...page)
        if (page.length < 1000) break
      }
    }
    guilds.sort((a, b) => a.name.localeCompare(b.name))
  } else if (!demoMode) {
    const memberships = check(
      await supabase.from('guild_members').select('guild_id').eq('user_id', req.auth.userId),
    )
    const ids = memberships.map((item) => item.guild_id)
    if (ids.length) {
      guilds = check(await supabase.from('guilds').select('id, name').in('id', ids).eq('is_active', true))
    }
  }

  const image_urls = await getImageUrls([
    ...data.gameplay_maps.map((item) => item.image_path),
    ...data.bidding_reservations.map((item) => item.image_path),
  ])

  res.json({
    ...data,
    guild: tx.data.guilds[0],
    guilds,
    current_member_id: member.id,
    current_permissions: req.adminView ? [...viewPermissions, 'settings'] : memberPermissions(tx, member),
    admin_view: Boolean(req.adminView),
    image_urls,
  })
}

const memberSchema = z.object({
  name: text(60),
  username,
  level: z.coerce.number().int().min(1).max(999),
  job: masterValue,
  role,
  guild_rank: rank,
  is_online: z.boolean().default(false),
  joined_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  discord: optionalText(100).default(''),
})

function ensureUnique(tx, values, memberId = null) {
  if (tx.list('guild_members').some(
    (item) => item.id !== memberId && item.username.toLowerCase() === values.username.toLowerCase(),
  )) fail(409, 'This username is already taken in this guild')
  if (tx.list('characters').some(
    (item) => item.member_id !== memberId && item.name.toLowerCase() === values.name.toLowerCase(),
  )) fail(409, 'This character name is already taken')
}

function ensureManageable(tx, actor, target, nextRank = target.guild_rank) {
  requirePermission(tx, actor, 'members')
  validateRank(tx, nextRank)
  if (nextRank === 'guild_master' && target.guild_rank !== 'guild_master') {
    fail(403, 'Only the super admin can invite a Guild Leader')
  }
  if (actor.guild_rank !== 'guild_master') {
    if (target.id === actor.id) {
      if (nextRank !== target.guild_rank) fail(403, 'You cannot change your own rank')
    } else if (rankLevel(tx, target.guild_rank) >= rankLevel(tx, actor.guild_rank)) {
      fail(403, 'You can only manage members below your own rank')
    }
    if (nextRank !== target.guild_rank) fail(403, 'Only the Guild Master can change guild ranks')
  }
  if (target.guild_rank === 'guild_master' && nextRank !== 'guild_master') {
    fail(400, 'The Guild Leader cannot be demoted')
  }
}

export const createMember = (req, res) => {
  const body = parse(memberSchema, req.body)
  return act(req, res, 'members', (tx, actor) => {
    validateRank(tx, body.guild_rank)
    if (body.guild_rank === 'guild_master') {
      fail(403, 'Only the super admin can invite a Guild Leader')
    }
    if (body.guild_rank !== 'member' && actor.guild_rank !== 'guild_master') {
      fail(403, 'Only the Guild Master can assign elevated ranks')
    }
    validateMaster(tx, 'job', body.job)
    validateMaster(tx, 'combat_role', body.role)
    ensureUnique(tx, body)
    const member = tx.insert('guild_members', {
      username: body.username,
      guild_rank: body.guild_rank,
      is_online: body.is_online,
      joined_at: body.joined_at,
      discord: body.discord,
    })
    tx.insert('characters', {
      member_id: member.id,
      name: body.name,
      level: body.level,
      job: body.job,
      role: body.role,
    })
    tx.log(actor.id, `Added ${body.name} to the guild`)
    return member
  })
}

export const updateMember = (req, res) => {
  const body = parse(memberSchema, req.body)
  return act(req, res, 'members', (tx, actor) => {
    const target = tx.get('guild_members', req.params.id)
    ensureManageable(tx, actor, target, body.guild_rank)
    ensureUnique(tx, body, target.id)
    const character = tx.list('characters').find((item) => item.member_id === target.id)
    if (!character) fail(404, 'Character not found')
    validateMaster(tx, 'job', body.job, character.job)
    validateMaster(tx, 'combat_role', body.role, character.role)
    tx.update('guild_members', target.id, {
      username: body.username,
      guild_rank: body.guild_rank,
      is_online: body.is_online,
      joined_at: body.joined_at,
      discord: body.discord,
    })
    tx.update('characters', character.id, {
      name: body.name,
      level: body.level,
      job: body.job,
      role: body.role,
    })
    tx.log(actor.id, `Updated member ${body.name}`)
    return target
  })
}

export const deleteMember = (req, res) =>
  act(req, res, 'members', (tx, actor) => {
    const target = tx.get('guild_members', req.params.id)
    ensureManageable(tx, actor, target)
    if (target.guild_rank === 'guild_master') {
      fail(400, 'The Guild Leader cannot be removed')
    }
    const character = tx.list('characters').find((item) => item.member_id === target.id)
    tx.remove('guild_members', target.id)
    tx.log(actor.id === target.id ? null : actor.id, `Removed ${character?.name ?? target.username} from the guild`)
  })

export const updateProfile = (req, res) => {
  const body = parse(profileSchema, req.body)
  return act(req, res, null, (tx, actor) => {
    ensureUnique(tx, { username: actor.username, name: body.name }, actor.id)
    const character = tx.list('characters').find((item) => item.member_id === actor.id)
    if (!character) fail(404, 'Character not found')
    validateMaster(tx, 'job', body.job, character.job)
    validateMaster(tx, 'combat_role', body.role, character.role)
    tx.update('guild_members', actor.id, { discord: body.discord })
    return tx.update('characters', character.id, {
      name: body.name,
      level: body.level,
      job: body.job,
      role: body.role,
      bio: body.bio,
    })
  })
}

export const updateGuild = (req, res) => {
  const body = parse(z.object({
    name: text(100),
    description: optionalText(2000),
  }), req.body)
  return act(req, res, 'settings', (tx, actor) => {
    const guild = tx.update('guilds', tx.guildId, body)
    tx.log(actor.id, 'Updated guild settings')
    return guild
  })
}
