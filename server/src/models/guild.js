import { randomUUID } from 'node:crypto'
import { demoMode, fail, supabase } from '../config.js'
import { defaultMasterData, defaultRoles } from '../defaults.js'

export const tables = [
  'guilds', 'guild_roles', 'guild_master_data', 'users', 'guild_members', 'characters', 'invitations',
  'raid_teams', 'raid_parties', 'party_members', 'announcements',
  'bidding_reservations', 'bids', 'bidding_entries', 'events', 'event_participants',
  'activity_logs', 'gameplay_maps', 'gameplay_strategies',
  'gameplay_strategy_parties', 'gameplay_pins', 'gameplay_movement_paths',
  'gameplay_movement_points', 'gameplay_strategy_steps',
  'gameplay_instructions', 'suggestions', 'forum_topics', 'forum_replies',
]

// Mirrors the foreign keys in the SQL migration for the in-memory view.
const relations = [
  ['guild_members', 'user_id', 'users', 'null'],
  ['characters', 'member_id', 'guild_members', 'cascade'],
  ['invitations', 'member_id', 'guild_members', 'cascade'],
  ['invitations', 'created_by', 'guild_members', 'null'],
  ['raid_parties', 'raid_team_id', 'raid_teams', 'cascade'],
  ['party_members', 'raid_team_id', 'raid_teams', 'cascade'],
  ['party_members', 'party_id', 'raid_parties', 'cascade'],
  ['party_members', 'character_id', 'characters', 'cascade'],
  ['announcements', 'author_id', 'guild_members', 'null'],
  ['bidding_reservations', 'winner_id', 'guild_members', 'null'],
  ['bidding_reservations', 'created_by', 'guild_members', 'null'],
  ['bids', 'reservation_id', 'bidding_reservations', 'cascade'],
  ['bids', 'member_id', 'guild_members', 'null'],
  ['bidding_entries', 'member_id', 'guild_members', 'null'],
  ['events', 'raid_team_id', 'raid_teams', 'null'],
  ['events', 'created_by', 'guild_members', 'null'],
  ['event_participants', 'event_id', 'events', 'cascade'],
  ['event_participants', 'member_id', 'guild_members', 'cascade'],
  ['activity_logs', 'member_id', 'guild_members', 'null'],
  ['gameplay_strategies', 'map_id', 'gameplay_maps', 'cascade'],
  ['gameplay_strategies', 'raid_team_id', 'raid_teams', 'null'],
  ['gameplay_strategy_parties', 'strategy_id', 'gameplay_strategies', 'cascade'],
  ['gameplay_strategy_parties', 'party_id', 'raid_parties', 'cascade'],
  ['gameplay_pins', 'strategy_id', 'gameplay_strategies', 'cascade'],
  ['gameplay_pins', 'party_id', 'raid_parties', 'null'],
  ['gameplay_pins', 'character_id', 'characters', 'null'],
  ['gameplay_movement_paths', 'strategy_id', 'gameplay_strategies', 'cascade'],
  ['gameplay_movement_paths', 'party_id', 'raid_parties', 'null'],
  ['gameplay_movement_points', 'path_id', 'gameplay_movement_paths', 'cascade'],
  ['gameplay_strategy_steps', 'strategy_id', 'gameplay_strategies', 'cascade'],
  ['gameplay_strategy_steps', 'party_id', 'raid_parties', 'null'],
  ['gameplay_strategy_steps', 'pin_id', 'gameplay_pins', 'null'],
  ['gameplay_strategy_steps', 'path_id', 'gameplay_movement_paths', 'null'],
  ['gameplay_instructions', 'strategy_id', 'gameplay_strategies', 'cascade'],
  ['gameplay_instructions', 'party_id', 'raid_parties', 'cascade'],
  ['forum_topics', 'member_id', 'guild_members', 'null'],
  ['forum_replies', 'topic_id', 'forum_topics', 'cascade'],
  ['forum_replies', 'member_id', 'guild_members', 'null'],
]

const defaults = {
  guild_roles: { level: 0, permissions: [] },
  guild_master_data: { sort_order: 0, is_active: true },
  guild_members: { user_id: null, guild_rank: 'member', discord: '', is_online: false },
  characters: { level: 1, bio: '' },
  invitations: { member_id: null, created_by: null, used_at: null },
  raid_teams: { description: '', is_active: true },
  raid_parties: { color: '#2fbf8a', sort_order: 0 },
  announcements: { event_at: null, pinned: false, author_id: null },
  bidding_reservations: { image_path: null, description: '', max_bidders: null, status: 'Upcoming', winner_id: null, created_by: null },
  bidding_entries: { description: '', quantity: 1, member_id: null },
  events: { description: '', raid_team_id: null, created_by: null },
  event_participants: { attendance: 'Registered' },
  gameplay_strategies: { raid_team_id: null, is_default: false, notes: '', version: 1 },
  gameplay_pins: { party_id: null, description: '', character_id: null, sequence: null, color: null },
  gameplay_movement_paths: { party_id: null, sort_order: 0 },
  gameplay_movement_points: { instruction: '' },
  gameplay_strategy_steps: { instruction: '', party_id: null, pin_id: null, path_id: null },
  gameplay_instructions: { party_id: null },
  suggestions: { status: 'New' },
  forum_topics: { pinned: false, locked: false },
}

export const demo = {
  guilds: new Map(),
  files: new Map(),
  sessions: new Map(),
  defaults: {
    roles: defaultRoles.map((item) => ({ id: randomUUID(), ...structuredClone(item) })),
    master_data: defaultMasterData.map((item) => ({ id: randomUUID(), ...structuredClone(item) })),
    revision: 0,
  },
}

export class Transaction {
  constructor(guildId, data) {
    this.guildId = guildId
    this.data = data
    this.changes = []
  }

  list(table) {
    return this.data[table] ?? []
  }

  find(table, id) {
    return this.list(table).find((row) => row.id === id)
  }

  get(table, id) {
    const row = this.find(table, id)
    if (!row) fail(404, 'Record not found')
    return row
  }

  insert(table, values) {
    const now = new Date().toISOString()
    const row = {
      id: randomUUID(),
      guild_id: this.guildId,
      ...(table === 'suggestions' ? { created_on: now.slice(0, 10) } : { created_at: now }),
      ...(defaults[table] ?? {}),
      ...values,
    }
    if (table === 'announcements' && !row.updated_at) row.updated_at = now
    if (table === 'forum_topics' && !row.last_activity_at) row.last_activity_at = now
    if (table === 'guild_members' && !row.joined_at) row.joined_at = now.slice(0, 10)
    this.data[table].push(row)
    this.changes.push({ op: 'insert', table, data: { ...row } })
    return row
  }

  update(table, id, values) {
    const row = this.get(table, id)
    Object.assign(row, values)
    this.changes.push({ op: 'update', table, id, data: { ...values } })
    return row
  }

  remove(table, id) {
    if (!this.find(table, id)) return
    this.changes.push({ op: 'delete', table, id })
    this.removeLocal(table, id)
  }

  // Database foreign keys perform cascading changes in Supabase.
  removeLocal(table, id) {
    this.data[table] = this.list(table).filter((row) => row.id !== id)
    for (const [child, column, parent, action] of relations) {
      if (parent !== table) continue
      for (const row of this.list(child).filter((item) => item[column] === id)) {
        if (action === 'cascade') this.removeLocal(child, row.id)
        else row[column] = null
      }
    }
  }

  log(memberId, action) {
    this.insert('activity_logs', { member_id: memberId, action })
  }
}

export function check(result) {
  if (result.error) {
    const error = new Error(result.error.message)
    error.code = result.error.code
    throw error
  }
  return result.data
}

export async function readGuild(guildId) {
  if (demoMode) {
    const data = demo.guilds.get(guildId)
    if (!data) fail(404, 'Guild not found')
    return new Transaction(guildId, structuredClone(data))
  }
  if (!supabase) fail(503, 'Supabase is not configured. Set the server environment variables or enable local demo mode.')
  const data = check(await supabase.rpc('read_guild_data', { p_guild_id: guildId }))
  return new Transaction(guildId, data)
}

const queues = new Map()

export async function mutateGuild(guildId, callback) {
  if (demoMode) {
    const previous = queues.get(guildId) ?? Promise.resolve()
    const current = previous.catch(() => {}).then(async () => {
      const tx = await readGuild(guildId)
      const result = await callback(tx)
      if (tx.changes.length) {
        // Preserve suggestions submitted independently while this transaction ran.
        tx.data.suggestions = structuredClone(demo.guilds.get(guildId).suggestions)
        tx.data.guilds[0].revision += 1
        demo.guilds.set(guildId, tx.data)
      }
      return result
    })
    queues.set(guildId, current)
    try {
      return await current
    } finally {
      if (queues.get(guildId) === current) queues.delete(guildId)
    }
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const tx = await readGuild(guildId)
    const revision = tx.data.guilds[0]?.revision
    if (revision === undefined) fail(404, 'Guild not found')
    const result = await callback(tx)
    if (!tx.changes.length) return result
    const { error } = await supabase.rpc('commit_guild_changes', {
      p_guild_id: guildId,
      p_revision: revision,
      p_changes: tx.changes,
    })
    if (!error) return result
    if (error.code === '40001') continue
    const wrapped = new Error(error.message)
    wrapped.code = error.code
    throw wrapped
  }
  fail(409, 'The guild was updated by someone else. Please try again.')
}

export function effectiveBidStatus(reservation) {
  const now = Date.now()
  if (reservation.status === 'Closed' || reservation.status === 'Awarded') return reservation.status
  if (now >= new Date(reservation.ends_at).getTime()) return 'Closed'
  if (reservation.status === 'Upcoming' && now >= new Date(reservation.starts_at).getTime()) return 'Open'
  return reservation.status
}
