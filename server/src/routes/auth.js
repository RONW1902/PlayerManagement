import { Router } from 'express'
import * as auth from '../controllers/auth.js'

export const authRouter = Router()

authRouter.get('/me', auth.getMe)
authRouter.post('/demo', auth.demoLogin)
authRouter.post('/demo/logout', auth.demoLogout)
authRouter.post('/invitation', auth.checkInvitation)
authRouter.post('/register', auth.register)
authRouter.post('/join', auth.authenticateJoiningUser, auth.joinAnotherGuild)

export const invitationRouter = Router()

invitationRouter.post('/', auth.createInvitation)
invitationRouter.delete('/:id', auth.revokeInvitation)
