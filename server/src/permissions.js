import { fail } from './config.js'
import { leaderPermissions, modules } from './defaults.js'

export function memberPermissions(tx, member) {
  if (!member) return []
  if (member.guild_rank === 'guild_master') return [...leaderPermissions]
  const role = tx.list('guild_roles').find((item) => item.key === member.guild_rank)
  if (!role) return []
  const result = new Set(role.permissions.filter((permission) => permission !== 'settings'))
  for (const module of modules) {
    if (result.has(module)) result.add(`view_${module}`)
  }
  return [...result]
}

export function can(tx, member, permission) {
  return memberPermissions(tx, member).includes(permission)
}

export function requirePermission(tx, member, permission) {
  if (!can(tx, member, permission)) fail(403, 'Your guild rank does not allow this action')
}

export function requireLeader(member) {
  if (member?.guild_rank !== 'guild_master') fail(403, 'Only the Guild Leader can perform this action')
}

export function rankLevel(tx, key) {
  if (key === 'guild_master') return 100
  return tx.list('guild_roles').find((item) => item.key === key)?.level ?? -1
}

export function validateRank(tx, key) {
  const role = tx.list('guild_roles').find((item) => item.key === key)
  if (!role) fail(400, 'Select a valid guild rank')
  return role
}

export function masterOptions(tx, category) {
  return tx.list('guild_master_data')
    .filter((item) => item.category === category && item.is_active)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(({ value, label }) => ({ value, label }))
}

export function validateMaster(tx, category, value, previous) {
  if (previous !== undefined && previous === value) return
  const item = tx.list('guild_master_data').find(
    (entry) => entry.category === category && entry.value === value && entry.is_active,
  )
  if (!item) fail(400, `Select an active value for ${category.replaceAll('_', ' ')}`)
}

export function masterLabel(tx, category, value) {
  return tx.list('guild_master_data').find(
    (item) => item.category === category && item.value === value,
  )?.label ?? value
}
