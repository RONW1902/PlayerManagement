import { Router } from 'express'
import * as community from '../controllers/community.js'

const router = Router()

router.post('/announcements', community.createAnnouncement)
router.put('/announcements/:id', community.updateAnnouncement)
router.delete('/announcements/:id', community.deleteAnnouncement)

router.post('/bidding', community.saveReservation)
router.put('/bidding/:id', community.saveReservation)
router.delete('/bidding/:id', community.deleteReservation)

router.post('/events', community.createEvent)
router.put('/events/:id', community.updateEvent)
router.delete('/events/:id', community.deleteEvent)
router.post('/events/:id/register', community.registerForEvent)
router.delete('/events/:id/register', community.cancelRegistration)
router.patch('/events/:id/participants/:participantId', community.updateAttendance)
router.delete('/events/:id/participants/:participantId', community.removeParticipant)

router.post('/suggestions', community.createSuggestion)
router.patch('/suggestions/:id', community.updateSuggestion)
router.delete('/suggestions/:id', community.deleteSuggestion)

router.post('/forum', community.createTopic)
router.patch('/forum/:id', community.updateTopic)
router.delete('/forum/:id', community.deleteTopic)
router.post('/forum/:id/replies', community.createReply)
router.delete('/forum/:id/replies/:replyId', community.deleteReply)

export default router
