import { Router } from 'express'
import * as guild from '../controllers/guild.js'
import { settingsRouter } from '../controllers/settings.js'

const router = Router()

router.use('/settings', settingsRouter())
router.get('/data', guild.getData)
router.post('/members', guild.createMember)
router.put('/members/:id', guild.updateMember)
router.delete('/members/:id', guild.deleteMember)
router.put('/profile', guild.updateProfile)
router.put('/guild', guild.updateGuild)

export default router
