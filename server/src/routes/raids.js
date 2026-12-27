import { Router } from 'express'
import * as raids from '../controllers/raids.js'

const router = Router()

router.post('/raids', raids.createTeam)
router.patch('/raids/:id', raids.updateTeam)
router.delete('/raids/:id', raids.deleteTeam)
router.post('/raids/:id/parties', raids.createParty)
router.patch('/parties/:id', raids.updateParty)
router.delete('/parties/:id', raids.deleteParty)
router.post('/raids/:id/assign', raids.assignCharacter)
router.delete('/raids/:id/characters/:characterId', raids.removeCharacter)

export default router
