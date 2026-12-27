import { demoMode, fail, supabase } from './config.js'
import { check, demo, mutateGuild } from './models/guild.js'
import { requirePermission } from './permissions.js'
import { characterSchema, optionalText } from './validation.js'

export function currentMember(tx, req) {
  const member = demoMode
    ? tx.find('guild_members', req.auth.memberId)
    : tx.list('guild_members').find((item) => item.user_id === req.auth.userId)
  if (!member) fail(403, 'You are not a member of this guild')
  if (tx.data.guilds[0]?.is_active === false) fail(403, 'This guild is disabled')
  return member
}

export async function getSession(req) {
  const header = req.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token) fail(401, 'Please sign in')

  if (demoMode) {
    const session = demo.sessions.get(token)
    if (!session) fail(401, 'Your demo session has expired. Please sign in again.')
    return { ...session, isSuperAdmin: session.superAdmin === true }
  }

  if (!supabase) fail(503, 'Supabase is not configured. Set the server environment variables or enable local demo mode.')
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) fail(401, 'Your session has expired. Please sign in again.')
  const adminId = process.env.SUPER_ADMIN_USER_ID?.trim()
  return { userId: data.user.id, isSuperAdmin: Boolean(adminId && data.user.id === adminId) }
}

export async function authenticateAdmin(req, _res, next) {
  const session = await getSession(req)
  if (!session.isSuperAdmin) fail(403, 'Only the super admin can access this area')
  req.auth = session
  next()
}

export async function authenticate(req, _res, next) {
  const session = await getSession(req)

  if (demoMode) {
    if (session.isSuperAdmin) fail(403, 'You are not a member of this guild')
    const requested = req.get('x-guild-id')
    if (requested && requested !== session.guildId) fail(403, 'You are not a member of this guild')
    if (demo.guilds.get(session.guildId)?.guilds[0]?.is_active === false) fail(403, 'This guild is disabled')
    req.auth = session
    req.guildId = session.guildId
    return next()
  }

  const memberships = check(
    await supabase.from('guild_members').select('id, guild_id').eq('user_id', session.userId).order('created_at'),
  )
  const requested = req.get('x-guild-id')
  let membership = requested
    ? memberships.find((item) => item.guild_id === requested)
    : memberships[0]
  if (!membership) fail(403, 'You are not a member of this guild')

  const ids = requested ? [membership.guild_id] : memberships.map((item) => item.guild_id)
  const guilds = check(await supabase.from('guilds').select('id, is_active').in('id', ids))
  if (!requested) {
    membership = memberships.find((item) =>
      guilds.some((guild) => guild.id === item.guild_id && guild.is_active),
    ) ?? membership
  }
  const guild = guilds.find((item) => item.id === membership.guild_id)
  if (!guild || !guild.is_active) fail(403, 'This guild is disabled')

  req.auth = { userId: session.userId, memberId: membership.id }
  req.guildId = membership.guild_id
  next()
}

export async function act(req, res, permission, callback) {
  const result = await mutateGuild(req.guildId, (tx) => {
    const member = currentMember(tx, req)
    if (permission) requirePermission(tx, member, permission)
    return callback(tx, member)
  })
  res.json(result ?? { ok: true })
  return result
}

export const profileSchema = characterSchema.extend({
  discord: optionalText(100).default(''),
  bio: optionalText(1000).default(''),
})
