import { Router } from 'express'
import { authenticateAdmin } from '../auth.js'
import * as admin from '../controllers/admin.js'
import { settingsRouter } from '../controllers/settings.js'
import { getAdminData } from '../controllers/guild.js'

const router = Router()

router.use(authenticateAdmin)
router.get('/guilds', admin.getGuilds)
router.get('/guilds/:id/data', getAdminData)
router.post('/guilds', admin.createGuild)
router.patch('/guilds/:id', admin.setGuildStatus)
router.post('/guilds/:id/invitation', admin.regenerateInvitation)
router.delete('/guilds/:id/invitation', admin.revokeInvitation)
router.get('/defaults', admin.readDefaults)
router.use('/defaults', settingsRouter(true))

export default router
