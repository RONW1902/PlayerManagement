import { randomUUID } from 'node:crypto'
import { demoMode, fail, supabase } from '../config.js'
import { check, demo } from './guild.js'

export async function addSuggestion(guildId, values) {
  const row = {
    id: randomUUID(),
    guild_id: guildId,
    title: values.title,
    message: values.message,
    status: 'New',
    created_on: new Date().toISOString().slice(0, 10),
  }
  if (demoMode) {
    demo.guilds.get(guildId).suggestions.push(row)
    return row
  }
  return check(await supabase.from('suggestions').insert(row).select().single())
}

export async function changeSuggestion(guildId, id, values) {
  if (demoMode) {
    const data = demo.guilds.get(guildId)
    const row = data.suggestions.find((item) => item.id === id)
    if (!row) fail(404, 'Suggestion not found')
    if (values === null) {
      data.suggestions = data.suggestions.filter((item) => item.id !== id)
      return null
    }
    Object.assign(row, values)
    return row
  }
  const query = values === null
    ? supabase.from('suggestions').delete()
    : supabase.from('suggestions').update(values)
  const rows = check(await query.eq('guild_id', guildId).eq('id', id).select())
  if (!rows.length) fail(404, 'Suggestion not found')
  return rows[0]
}
