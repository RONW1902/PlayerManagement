import { bucket, demoMode, supabase } from './config.js'
import { check, tables } from './models/guild.js'
import { createSeedData } from './seed-data.js'
import { getDefaults } from './models/admin.js'

async function seed() {
  if (demoMode) {
    throw new Error('Disable DEMO_MODE in server/.env before seeding Supabase.')
  }
  if (!supabase) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server/.env.')
  }

  const password = process.env.SEED_PASSWORD
  if (!password || password.length < 8 || password.length > 72) {
    throw new Error('Set SEED_PASSWORD in server/.env to a password between 8 and 72 characters.')
  }

  const guildName = process.env.SEED_GUILD_NAME || 'Valhalla Knights'
  const suffix = process.env.SEED_USERNAME_SUFFIX || ''
  const domain = process.env.SEED_EMAIL_DOMAIN || 'example.com'
  if (!/^[a-z0-9_.-]*$/.test(suffix)) {
    throw new Error('SEED_USERNAME_SUFFIX may contain lowercase letters, numbers, dots, underscores, and hyphens.')
  }

  const existing = check(await supabase.from('guilds').select('id').eq('name', guildName).limit(1))
  if (existing.length) {
    throw new Error(`A guild named "${guildName}" already exists. Seeding stopped without changing existing data.`)
  }

  const defaults = await getDefaults()
  const { data, files, guildId } = createSeedData({ guildName, usernameSuffix: suffix, defaults })
  for (const user of data.users) user.email = `${user.username}@${domain}`

  const conflicts = check(
    await supabase.from('users').select('username').in('username', data.users.map((user) => user.username)),
  )
  if (conflicts.length) {
    throw new Error('Seed usernames already exist. Set a different SEED_USERNAME_SUFFIX and try again.')
  }

  const createdUsers = []
  const uploadedFiles = []
  let guildCreated = false

  try {
    const { guild_id: _guildId, ...guild } = data.guilds[0]
    check(await supabase.from('guilds').insert(guild))
    guildCreated = true

    for (const user of data.users) {
      const result = await supabase.auth.admin.createUser({
        email: user.email,
        password,
        email_confirm: true,
      })
      if (result.error) throw result.error
      createdUsers.push(result.data.user.id)
      const member = data.guild_members.find((item) => item.user_id === user.id)
      if (member) member.user_id = result.data.user.id
      user.id = result.data.user.id
    }

    for (const [path, file] of files) {
      const { error } = await supabase.storage
        .from(bucket)
        .upload(path, file.buffer, { contentType: file.contentType, upsert: false })
      if (error) throw error
      uploadedFiles.push(path)
    }

    const changes = []
    for (const table of tables) {
      if (table === 'guilds' || table === 'suggestions') continue
      for (const row of data[table]) changes.push({ op: 'insert', table, data: row })
    }

    check(await supabase.rpc('commit_guild_changes', {
      p_guild_id: guildId,
      p_revision: 0,
      p_changes: changes,
    }))
    if (data.suggestions.length) {
      check(await supabase.from('suggestions').insert(data.suggestions))
    }

    console.log(`Created guild "${guildName}". Sign in with the password from SEED_PASSWORD:`)
    for (const user of data.users) {
      const member = data.guild_members.find((item) => item.user_id === user.id)
      console.log(`  ${member.guild_rank}: ${user.email}`)
    }
  } catch (error) {
    if (uploadedFiles.length) {
      const { error: cleanupError } = await supabase.storage.from(bucket).remove(uploadedFiles)
      if (cleanupError) console.error('Could not remove seed images:', cleanupError.message)
    }
    if (guildCreated) {
      const { error: cleanupError } = await supabase.from('guilds').delete().eq('id', guildId)
      if (cleanupError) console.error('Could not remove seed guild:', cleanupError.message)
    }
    for (const userId of createdUsers) {
      const { error: cleanupError } = await supabase.auth.admin.deleteUser(userId)
      if (cleanupError) console.error('Could not remove seed account:', cleanupError.message)
    }
    throw error
  }
}

seed().catch((error) => {
  console.error('Seeding failed:', error.message)
  process.exitCode = 1
})
