import { randomUUID } from 'node:crypto'
import { demoMode, fail, supabase } from '../config.js'
import { check, demo, tables } from './guild.js'

export async function getDefaults() {
  if (demoMode) return structuredClone(demo.defaults)
  return check(await supabase.from('platform_defaults').select('roles, master_data, revision').eq('id', 1).single())
}

export async function updateDefaults(callback) {
  if (demoMode) {
    const next = structuredClone(demo.defaults)
    const result = callback(next)
    next.revision += 1
    demo.defaults = next
    return result
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const next = await getDefaults()
    const result = callback(next)
    const updated = check(
      await supabase.from('platform_defaults')
        .update({ roles: next.roles, master_data: next.master_data, revision: next.revision + 1 })
        .eq('id', 1)
        .eq('revision', next.revision)
        .select('id'),
    )
    if (updated.length) return result
  }
  fail(409, 'The default settings were updated by someone else. Please try again.')
}

export async function listGuilds() {
  if (demoMode) {
    return [...demo.guilds.values()].map((data) => ({
      ...data.guilds[0],
      members: data.guild_members,
      invitations: data.invitations,
    }))
  }
  const guilds = check(await supabase.from('guilds').select('*').order('created_at', { ascending: false }))
  const members = []
  const invitations = []
  // Supabase limits the number of rows returned by a single request.
  for (const [table, columns, target] of [
    ['guild_members', 'id, guild_id, username, guild_rank', members],
    ['invitations', 'id, guild_id, guild_rank, expires_at, used_at, created_at', invitations],
  ]) {
    for (let offset = 0; ; offset += 1000) {
      const rows = check(
        await supabase.from(table).select(columns).order('id').range(offset, offset + 999),
      )
      target.push(...rows)
      if (rows.length < 1000) break
    }
  }
  return guilds.map((guild) => ({
    ...guild,
    members: members.filter((item) => item.guild_id === guild.id),
    invitations: invitations.filter((item) => item.guild_id === guild.id),
  }))
}

export async function createGuild({ name, description }, tokenHash, expiresAt) {
  if (!demoMode) {
    return check(await supabase.rpc('create_guild_with_leader_invitation', {
      p_name: name,
      p_description: description,
      p_token_hash: tokenHash,
      p_expires_at: expiresAt,
    }))
  }
  const guildId = randomUUID()
  const now = new Date().toISOString()
  const data = Object.fromEntries(tables.map((table) => [table, []]))
  const row = (values) => ({ id: randomUUID(), guild_id: guildId, created_at: now, ...structuredClone(values) })
  data.guilds.push({
    id: guildId, guild_id: guildId, name, description, revision: 0, is_active: true, created_at: now,
  })
  data.guild_roles = demo.defaults.roles.map(({ id: _id, ...item }) => row(item))
  data.guild_master_data = demo.defaults.master_data.map(({ id: _id, ...item }) => row(item))
  data.invitations.push(row({
    token_hash: tokenHash,
    guild_rank: 'guild_master',
    member_id: null,
    created_by: null,
    expires_at: expiresAt,
    used_at: null,
  }))
  demo.guilds.set(guildId, data)
  return guildId
}
