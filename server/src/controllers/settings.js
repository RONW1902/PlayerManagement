import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { fail } from '../config.js'
import { act } from '../auth.js'
import { updateDefaults } from '../models/admin.js'
import { assignablePermissions, masterCategories, masterReferences, modules } from '../defaults.js'
import { requireLeader } from '../permissions.js'
import { parse, text } from '../validation.js'

const categorySchema = z.enum(masterCategories)
const masterSchema = z.object({
  category: categorySchema,
  label: text(100),
  is_active: z.boolean().default(true),
})
const roleSchema = z.object({
  name: text(60),
  level: z.coerce.number().int().min(0).max(99),
  permissions: z.array(z.enum(assignablePermissions)).max(assignablePermissions.length),
})

function get(store, table, id) {
  const row = store.list(table).find((item) => item.id === id)
  if (!row) fail(404, 'Record not found')
  return row
}

function validateMasterLabel(category, label) {
  if ((category === 'job' || category === 'combat_role') && label.length > 60) {
    fail(400, 'Classes and combat roles can have at most 60 characters')
  }
}

function normalizePermissions(permissions) {
  const result = new Set(permissions)
  for (const module of modules) {
    if (result.has(module)) result.add(`view_${module}`)
  }
  return [...result]
}

export function settingsRouter(platform = false) {
  const router = Router()

  async function run(req, res, action, callback) {
    if (platform) {
      const result = await updateDefaults((defaults) => {
        const store = {
          list: (table) => defaults[table === 'guild_roles' ? 'roles' : 'master_data'],
          insert(table, values) {
            const row = { id: randomUUID(), ...values }
            this.list(table).push(row)
            return row
          },
          update(table, id, values) {
            return Object.assign(get(this, table, id), values)
          },
          remove(table, id) {
            const list = this.list(table)
            list.splice(list.findIndex((item) => item.id === id), 1)
          },
        }
        return callback(store, null)
      })
      return res.json(result ?? { ok: true })
    }
    return act(req, res, null, (tx, actor) => {
      requireLeader(actor)
      const result = callback(tx, tx)
      tx.log(actor.id, action)
      return result
    })
  }

  router.post('/master-data', (req, res) => {
    const body = parse(masterSchema, req.body)
    validateMasterLabel(body.category, body.label)
    return run(req, res, `Added master data ${body.label}`, (store) => {
      const entries = store.list('guild_master_data').filter((item) => item.category === body.category)
      if (entries.some((item) => item.label.toLowerCase() === body.label.toLowerCase())) {
        fail(409, 'This entry already exists')
      }
      const value = entries.some((item) => item.value.toLowerCase() === body.label.toLowerCase())
        ? randomUUID()
        : body.label
      return store.insert('guild_master_data', {
        ...body,
        value,
        sort_order: entries.reduce((max, item) => Math.max(max, item.sort_order + 1), 0),
      })
    })
  })

  router.put('/master-data/:id', (req, res) => {
    const body = parse(masterSchema.omit({ category: true }), req.body)
    return run(req, res, `Updated master data ${body.label}`, (store) => {
      const entry = get(store, 'guild_master_data', req.params.id)
      validateMasterLabel(entry.category, body.label)
      if (store.list('guild_master_data').some(
        (item) => item.id !== entry.id && item.category === entry.category
          && item.label.toLowerCase() === body.label.toLowerCase(),
      )) fail(409, 'This entry already exists')
      return store.update('guild_master_data', entry.id, body)
    })
  })

  router.patch('/master-data/:id/move', (req, res) => {
    const { direction } = parse(z.object({ direction: z.enum(['up', 'down']) }), req.body)
    return run(req, res, 'Reordered master data', (store) => {
      const entry = get(store, 'guild_master_data', req.params.id)
      const entries = store.list('guild_master_data')
        .filter((item) => item.category === entry.category)
        .sort((a, b) => a.sort_order - b.sort_order)
      const index = entries.findIndex((item) => item.id === entry.id)
      const target = direction === 'up' ? index - 1 : index + 1
      if (target < 0 || target >= entries.length) return { ok: true }
      ;[entries[index], entries[target]] = [entries[target], entries[index]]
      entries.forEach((item, position) => {
        if (item.sort_order !== position) store.update('guild_master_data', item.id, { sort_order: position })
      })
      return { ok: true }
    })
  })

  router.delete('/master-data/:id', (req, res) =>
    run(req, res, 'Deleted master data', (store, tx) => {
      const entry = get(store, 'guild_master_data', req.params.id)
      if (tx) {
        const used = masterReferences[entry.category].some(([table, column]) =>
          tx.list(table).some((row) => row[column] === entry.value),
        )
        if (used) fail(409, 'This entry is in use. Deactivate it instead.')
      }
      store.remove('guild_master_data', entry.id)
    }),
  )

  router.post('/roles', (req, res) => {
    const body = parse(roleSchema, req.body)
    return run(req, res, `Created role ${body.name}`, (store) => {
      if (store.list('guild_roles').some((item) => item.name.toLowerCase() === body.name.toLowerCase())) {
        fail(409, 'A role with this name already exists')
      }
      return store.insert('guild_roles', {
        ...body,
        key: `role_${randomUUID()}`,
        permissions: normalizePermissions(body.permissions),
      })
    })
  })

  router.put('/roles/:id', (req, res) => {
    const body = parse(roleSchema, req.body)
    return run(req, res, `Updated role ${body.name}`, (store) => {
      const role = get(store, 'guild_roles', req.params.id)
      if (store.list('guild_roles').some(
        (item) => item.id !== role.id && item.name.toLowerCase() === body.name.toLowerCase(),
      )) fail(409, 'A role with this name already exists')
      if (role.key === 'guild_master') {
        return store.update('guild_roles', role.id, { name: body.name })
      }
      return store.update('guild_roles', role.id, {
        ...body,
        permissions: normalizePermissions(body.permissions),
      })
    })
  })

  router.delete('/roles/:id', (req, res) =>
    run(req, res, 'Deleted role', (store, tx) => {
      const role = get(store, 'guild_roles', req.params.id)
      if (role.key === 'guild_master' || role.key === 'member') {
        fail(400, 'The Guild Leader and default Member roles cannot be deleted')
      }
      if (tx) {
        if (tx.list('guild_members').some((member) => member.guild_rank === role.key)) {
          fail(409, 'This role is assigned to members. Assign them another role first.')
        }
        const invitations = tx.list('invitations').filter((item) => item.guild_rank === role.key)
        if (invitations.some((item) => !item.used_at && new Date(item.expires_at) > new Date())) {
          fail(409, 'This role has pending invitations. Revoke them first.')
        }
        for (const invitation of invitations) tx.remove('invitations', invitation.id)
      }
      store.remove('guild_roles', role.id)
    }),
  )

  return router
}
