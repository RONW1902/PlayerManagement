import cors from 'cors'
import express from 'express'
import { ZodError } from 'zod'
import { demoMode, HttpError, supabase } from './config.js'
import { demo } from './models/guild.js'
import { createSeedData, hashToken } from './seed-data.js'
import { authenticate } from './auth.js'
import { authRouter, invitationRouter } from './routes/auth.js'
import guildRouter from './routes/guild.js'
import raidsRouter from './routes/raids.js'
import gameplayRouter from './routes/gameplay.js'
import communityRouter from './routes/community.js'
import adminRouter from './routes/admin.js'

if (demoMode) {
  const seed = createSeedData()
  seed.data.invitations.push({
    id: crypto.randomUUID(),
    guild_id: seed.guildId,
    token_hash: hashToken('DEMO-INVITE'),
    guild_rank: 'member',
    member_id: null,
    created_by: seed.data.guild_members[0].id,
    expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    used_at: null,
    created_at: new Date().toISOString(),
  })
  demo.guilds.set(seed.guildId, seed.data)
  for (const [path, file] of seed.files) demo.files.set(path, file)
}

const app = express()
const port = Number(process.env.PORT) || 5000

app.disable('x-powered-by')
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Guild-Id'],
}))
app.use(express.json({ limit: '15mb' }))

app.get('/', (_req, res) => {
  res.json({ message: 'Server is running' })
})

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' })
})

app.get('/api/config', (_req, res) => {
  res.json({ demo: demoMode, configured: demoMode || Boolean(supabase) })
})

app.use('/api/auth', authRouter)
app.use('/api/admin', adminRouter)
app.use('/api', authenticate)
app.use('/api/invitations', invitationRouter)
app.use('/api', guildRouter, raidsRouter, gameplayRouter, communityRouter)

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' })
})

app.use((error, req, res, _next) => {
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: error.issues.map((issue) => `${issue.path.join('.') || 'Input'}: ${issue.message}`).join('; '),
    })
  }
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message })
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The uploaded data is too large' })
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request' })
  }
  if (error.code === '23505') {
    return res.status(409).json({ error: 'This record already exists or conflicts with another record' })
  }
  if (error.code === '23514' || error.code === '23503' || error.code === '22P02') {
    return res.status(400).json({ error: error.message })
  }
  if (!req.path.includes('/suggestions')) {
    console.error('Server error:', error.message)
  }
  res.status(500).json({ error: 'An unexpected server error occurred' })
})

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}${demoMode ? ' (demo mode)' : ''}`)
})
