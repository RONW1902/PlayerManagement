import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { fail } from '../config.js'
import { createGuild as saveGuild, getDefaults, listGuilds } from '../models/admin.js'
import { mutateGuild } from '../models/guild.js'
import { hashToken } from '../seed-data.js'
import { id, optionalText, parse, text } from '../validation.js'

const expirySchema = z.number().int().min(1).max(30).default(7)

function newInvitation(days) {
  const token = randomBytes(24).toString('base64url')
  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + days * 86400000).toISOString(),
  }
}

export const getGuilds = async (_req, res) => {
  const guilds = await listGuilds()
  res.json(guilds
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(({ members, invitations, ...guild }) => {
      const leader = members.find((member) => member.guild_rank === 'guild_master')
      const invitation = invitations
        .filter((item) => item.guild_rank === 'guild_master' && !item.used_at)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
      return {
        id: guild.id,
        name: guild.name,
        description: guild.description,
        is_active: guild.is_active !== false,
        created_at: guild.created_at,
        leader: leader?.username ?? null,
        member_count: members.length,
        invitation_status: leader
          ? 'Registered'
          : !invitation ? 'Revoked'
            : new Date(invitation.expires_at) <= new Date() ? 'Expired' : 'Pending',
        invitation_expires_at: invitation?.expires_at ?? null,
      }
    }))
}

export const createGuild = async (req, res) => {
  const body = parse(z.object({
    name: text(100),
    description: optionalText(2000).default(''),
    expires_days: expirySchema,
  }), req.body)
  const invitation = newInvitation(body.expires_days)
  const guildId = await saveGuild(body, invitation.tokenHash, invitation.expiresAt)
  res.status(201).json({ guild_id: guildId, guild_name: body.name, token: invitation.token })
}

export const setGuildStatus = async (req, res) => {
  const guildId = parse(id, req.params.id)
  const body = parse(z.object({ is_active: z.boolean() }), req.body)
  await mutateGuild(guildId, (tx) => {
    tx.update('guilds', guildId, { is_active: body.is_active })
  })
  res.json({ ok: true })
}

export const regenerateInvitation = async (req, res) => {
  const guildId = parse(id, req.params.id)
  const body = parse(z.object({ expires_days: expirySchema }), req.body ?? {})
  const invitation = newInvitation(body.expires_days)
  const result = await mutateGuild(guildId, (tx) => {
    if (tx.list('guild_members').some((member) => member.guild_rank === 'guild_master')) {
      fail(409, 'This guild already has a Guild Leader')
    }
    for (const item of tx.list('invitations').filter((entry) => entry.guild_rank === 'guild_master' && !entry.used_at)) {
      tx.remove('invitations', item.id)
    }
    tx.insert('invitations', {
      token_hash: invitation.tokenHash,
      guild_rank: 'guild_master',
      expires_at: invitation.expiresAt,
    })
    return { guild_id: guildId, guild_name: tx.data.guilds[0].name, token: invitation.token }
  })
  res.json(result)
}

export const revokeInvitation = async (req, res) => {
  const guildId = parse(id, req.params.id)
  await mutateGuild(guildId, (tx) => {
    if (tx.list('guild_members').some((member) => member.guild_rank === 'guild_master')) {
      fail(409, 'This guild already has a Guild Leader')
    }
    for (const item of tx.list('invitations').filter((entry) => entry.guild_rank === 'guild_master' && !entry.used_at)) {
      tx.remove('invitations', item.id)
    }
  })
  res.json({ ok: true })
}

export const readDefaults = async (_req, res) => {
  const defaults = await getDefaults()
  res.json({ guild_roles: defaults.roles, guild_master_data: defaults.master_data })
}
