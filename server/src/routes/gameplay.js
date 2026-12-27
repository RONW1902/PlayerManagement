import { Router } from 'express'
import * as gameplay from '../controllers/gameplay.js'

const router = Router()

router.post('/maps', gameplay.uploadMap)
router.patch('/maps/:id', gameplay.updateMap)
router.delete('/maps/:id', gameplay.deleteMap)
router.post('/maps/:id/plans', gameplay.createPlan)
router.patch('/plans/:id', gameplay.updatePlan)
router.delete('/plans/:id', gameplay.deletePlan)
router.put('/plans/:id', gameplay.savePlan)
router.post('/plans/:id/duplicate', gameplay.duplicatePlan)

export default router
