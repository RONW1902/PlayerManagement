import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { demoMode, fail, supabase } from '../config.js'
import { check, demo, mutateGuild, readGuild } from '../models/guild.js'
import { hashToken } from '../seed-data.js'
import { masterOptions, requireLeader, validateMaster, validateRank } from '../permissions.js'
import { characterSchema, id, parse, rank, text, username } from '../validation.js'
import { act, authenticate, getSession } from '../auth.js'

function createDemoSession(guildId, memberId) {
  const token = randomBytes(32).toString('hex')
  demo.sessions.set(token, { guildId, memberId })
  return token
}

export const demoLogin = async (req, res) => {
  if (!demoMode) fail(404, 'Demo mode is disabled')
  const body = parse(z.object({
    guild_rank: rank.default('guild_master'),
    guild_id: id.optional(),
  }), req.body ?? {})

  if (body.guild_rank === 'super_admin') {
    const token = randomBytes(32).toString('hex')
    demo.sessions.set(token, { superAdmin: true })
    return res.json({ token })
  }

  const header = req.get('authorization') ?? ''
  const current = header.startsWith('Bearer ') ? demo.sessions.get(header.slice(7)) : null
  const guildId = body.guild_id ?? current?.guildId ?? [...demo.guilds.keys()][0]
  const data = demo.guilds.get(guildId)
  if (!data) fail(404, 'Guild not found')
  if (data.guilds[0].is_active === false) fail(403, 'This guild is disabled')

  let member = data.guild_members.find((item) => item.guild_rank === body.guild_rank && item.user_id)
    ?? data.guild_members.find((item) => item.guild_rank === body.guild_rank)
  if (!member) {
    const role = data.guild_roles.find((item) => item.key === body.guild_rank)
    if (!role || role.key === 'guild_master') fail(404, 'No demo member has this rank')
    const job = data.guild_master_data.find((item) => item.category === 'job' && item.is_active)
    const combat = data.guild_master_data.find((item) => item.category === 'combat_role' && item.is_active)
    if (!job || !combat) fail(400, 'Add an active class and combat role before previewing this rank')
    member = await mutateGuild(guildId, (tx) => {
      const suffix = randomUUID().slice(0, 8)
      const created = tx.insert('guild_members', {
        username: `demo-${suffix}`,
        guild_rank: role.key,
      })
      tx.insert('characters', {
        member_id: created.id,
        name: `Demo ${role.name} ${suffix}`,
        job: job.value,
        role: combat.value,
      })
      return created
    })
  }
  res.json({ token: createDemoSession(guildId, member.id) })
}

export const getMe = async (req, res) => {
  const session = await getSession(req)
  let hasGuild = false
  if (demoMode) {
    hasGuild = Boolean(session.guildId)
  } else {
    const memberships = check(
      await supabase.from('guild_members').select('id').eq('user_id', session.userId).limit(1),
    )
    hasGuild = memberships.length > 0
  }
  res.json({ is_super_admin: session.isSuperAdmin, has_guild: hasGuild })
}

export const demoLogout = (req, res) => {
  const header = req.get('authorization') ?? ''
  if (demoMode && header.startsWith('Bearer ')) demo.sessions.delete(header.slice(7))
  res.json({ ok: true })
}

async function findInvitation(token) {
  const tokenHash = hashToken(token)
  let invitation
  if (demoMode) {
    for (const data of demo.guilds.values()) {
      invitation = data.invitations.find((item) => item.token_hash === tokenHash)
      if (invitation) break
    }
  } else {
    if (!supabase) fail(503, 'Supabase is not configured.')
    invitation = check(
      await supabase.from('invitations').select('*').eq('token_hash', tokenHash).maybeSingle(),
    )
  }
  validateInvitation(invitation)
  return invitation
}

function validateInvitation(invitation) {
  if (!invitation || invitation.used_at || new Date(invitation.expires_at) <= new Date()) {
    fail(400, 'This invitation is invalid, expired, or already used')
  }
}

export const checkInvitation = async (req, res) => {
  const { invitation: token } = parse(z.object({ invitation: text(200) }), req.body)
  const invitation = await findInvitation(token)
  const tx = await readGuild(invitation.guild_id)
  validateGuildInvitation(tx, tx.get('invitations', invitation.id))
  const member = invitation.member_id ? tx.find('guild_members', invitation.member_id) : null
  const character = member
    ? tx.list('characters').find((item) => item.member_id === member.id)
    : null
  res.json({
    guild_name: tx.data.guilds[0].name,
    guild_rank: invitation.guild_rank,
    guild_rank_name: validateRank(tx, invitation.guild_rank).name,
    jobs: masterOptions(tx, 'job'),
    roles: masterOptions(tx, 'combat_role'),
    member: member ? { username: member.username } : null,
    character: character
      ? { name: character.name, level: character.level, job: character.job, role: character.role }
      : null,
  })
}

function validateGuildInvitation(tx, invitation) {
  validateInvitation(invitation)
  if (tx.data.guilds[0]?.is_active === false) fail(403, 'This guild is disabled')
  validateRank(tx, invitation.guild_rank)
  if (invitation.guild_rank === 'guild_master') {
    if (tx.list('guild_members').some((member) => member.guild_rank === 'guild_master')) {
      fail(409, 'This guild already has a Guild Leader')
    }
  } else {
    const creator = invitation.created_by ? tx.find('guild_members', invitation.created_by) : null
    if (creator?.guild_rank !== 'guild_master') {
      fail(400, 'This invitation is invalid, expired, or already used')
    }
  }
}

function joinGuild(tx, invitationId, user, profile, existingUser = false) {
  const invitation = tx.get('invitations', invitationId)
  validateGuildInvitation(tx, invitation)

  if (existingUser) {
    if (tx.list('guild_members').some((member) => member.user_id === user.id)) {
      fail(409, 'You already belong to this guild')
    }
  } else {
    if (tx.list('users').some((item) => item.username.toLowerCase() === user.username.toLowerCase())) {
      fail(409, 'This username is already taken')
    }
    tx.insert('users', {
      id: user.id,
      username: user.username,
      email: user.email,
    })
  }

  let member
  if (invitation.member_id) {
    member = tx.get('guild_members', invitation.member_id)
    if (member.user_id) fail(409, 'This member already has an account')
    if (member.guild_rank === 'guild_master') fail(403, 'This member cannot receive a member invitation')
    if (tx.list('guild_members').some((item) => item.id !== member.id && item.username.toLowerCase() === user.username.toLowerCase())) {
      fail(409, 'This username is already taken in this guild')
    }
    member = tx.update('guild_members', member.id, {
      user_id: user.id,
      username: user.username,
      guild_rank: invitation.guild_rank,
    })
  } else {
    if (tx.list('guild_members').some((item) => item.username.toLowerCase() === user.username.toLowerCase())) {
      fail(409, 'This username is already taken in this guild')
    }
    if (!profile) fail(400, 'Character details are required')
    validateMaster(tx, 'job', profile.job)
    validateMaster(tx, 'combat_role', profile.role)
    if (tx.list('characters').some((item) => item.name.toLowerCase() === profile.name.toLowerCase())) {
      fail(409, 'This character name is already taken')
    }
    member = tx.insert('guild_members', {
      user_id: user.id,
      username: user.username,
      guild_rank: invitation.guild_rank,
    })
    tx.insert('characters', { member_id: member.id, ...profile })
  }

  tx.update('invitations', invitation.id, { used_at: new Date().toISOString() })
  tx.log(member.id, 'Joined the guild')
  return member
}

const registrationSchema = z.object({
  invitation: text(200),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
  username,
  character: characterSchema.optional(),
})

export const register = async (req, res) => {
  const body = parse(registrationSchema, req.body)
  const invitation = await findInvitation(body.invitation)

  if (demoMode) {
    const user = { id: randomUUID(), username: body.username, email: body.email }
    const member = await mutateGuild(invitation.guild_id, (tx) =>
      joinGuild(tx, invitation.id, user, body.character),
    )
    return res.status(201).json({
      token: createDemoSession(invitation.guild_id, member.id),
      guild_id: invitation.guild_id,
    })
  }

  const existing = check(
    await supabase.from('users').select('id').eq('username', body.username).maybeSingle(),
  )
  if (existing) fail(409, 'This username is already taken')

  // Validate the requested membership before creating an authentication account.
  const preview = await readGuild(invitation.guild_id)
  joinGuild(preview, invitation.id, { id: randomUUID(), username: body.username, email: body.email }, body.character)

  const { data, error } = await supabase.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,
  })
  if (error) fail(400, error.message)

  try {
    await mutateGuild(invitation.guild_id, (tx) =>
      joinGuild(tx, invitation.id, {
        id: data.user.id,
        username: body.username,
        email: body.email,
      }, body.character),
    )
  } catch (err) {
    await supabase.auth.admin.deleteUser(data.user.id)
    throw err
  }
  res.status(201).json({ guild_id: invitation.guild_id })
}

export const joinAnotherGuild = async (req, res) => {
  if (demoMode) fail(400, 'Joining another guild requires a Supabase account')
  const body = parse(z.object({
    invitation: text(200),
    character: characterSchema.optional(),
  }), req.body)
  const invitation = await findInvitation(body.invitation)
  const user = check(await supabase.from('users').select('*').eq('id', req.auth.userId).maybeSingle())
  if (user) {
    await mutateGuild(invitation.guild_id, (tx) => joinGuild(tx, invitation.id, user, body.character, true))
  } else {
    if (!req.auth.isSuperAdmin) fail(403, 'You are not a member of this guild')
    const details = parse(z.object({ username }), req.body)
    const { data, error } = await supabase.auth.admin.getUserById(req.auth.userId)
    if (error || !data.user) fail(401, 'Your session has expired. Please sign in again.')
    const existing = check(await supabase.from('users').select('id').eq('username', details.username).maybeSingle())
    if (existing) fail(409, 'This username is already taken')
    await mutateGuild(invitation.guild_id, (tx) => joinGuild(tx, invitation.id, {
      id: req.auth.userId,
      username: details.username,
      email: data.user.email ?? '',
    }, body.character))
  }
  res.status(201).json({ guild_id: invitation.guild_id })
}

export async function authenticateJoiningUser(req, res, next) {
  const session = await getSession(req)
  if (session.isSuperAdmin && !demoMode) {
    req.auth = session
    return next()
  }
  return authenticate(req, res, next)
}

export const createInvitation = async (req, res) => {
  const body = parse(z.object({
    guild_rank: rank.default('member'),
    member_id: id.nullable().default(null),
    expires_days: z.number().int().min(1).max(30).default(7),
  }), req.body)
  const token = randomBytes(24).toString('base64url')

  await act(req, res, null, (tx, actor) => {
    requireLeader(actor)
    validateRank(tx, body.guild_rank)
    if (body.guild_rank === 'guild_master') {
      fail(403, 'Only the super admin can invite a Guild Leader')
    }
    if (body.member_id) {
      const member = tx.get('guild_members', body.member_id)
      if (member.user_id) fail(400, 'This member already has an account')
      if (member.guild_rank === 'guild_master') {
        fail(403, 'You cannot invite an account for this member')
      }
    }
    const invitation = tx.insert('invitations', {
      token_hash: hashToken(token),
      guild_rank: body.guild_rank,
      member_id: body.member_id,
      created_by: actor.id,
      expires_at: new Date(Date.now() + body.expires_days * 86400000).toISOString(),
    })
    tx.log(actor.id, 'Created a guild invitation')
    const safe = { ...invitation }
    delete safe.token_hash
    return { ...safe, token }
  })
}

export const revokeInvitation = (req, res) =>
  act(req, res, null, (tx, actor) => {
    requireLeader(actor)
    const invitation = tx.get('invitations', req.params.id)
    tx.remove('invitations', invitation.id)
    tx.log(actor.id, 'Revoked a guild invitation')
  })
