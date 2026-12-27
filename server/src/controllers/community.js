import { createHmac, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { fail } from '../config.js'
import { act, currentMember } from '../auth.js'
import { readGuild } from '../models/guild.js'
import { addSuggestion, changeSuggestion } from '../models/suggestions.js'
import { can, requirePermission, validateMaster } from '../permissions.js'
import { date, id, masterValue, optionalText, parse, text } from '../validation.js'

const optionalId = id.nullable().default(null)

const announcementSchema = z.object({
  title: text(150),
  description: text(5000),
  event_at: date.nullable().default(null),
  category: masterValue,
  pinned: z.boolean().default(false),
})

export const createAnnouncement = (req, res) => {
  const body = parse(announcementSchema, req.body)
  return act(req, res, 'announcements', (tx, actor) => {
    validateMaster(tx, 'announcement_category', body.category)
    const row = tx.insert('announcements', { ...body, author_id: actor.id })
    tx.log(actor.id, `Published announcement ${row.title}`)
    return row
  })
}

export const updateAnnouncement = (req, res) => {
  const body = parse(announcementSchema, req.body)
  return act(req, res, 'announcements', (tx, actor) => {
    validateMaster(tx, 'announcement_category', body.category, tx.get('announcements', req.params.id).category)
    const row = tx.update('announcements', req.params.id, {
      ...body,
      updated_at: new Date().toISOString(),
    })
    tx.log(actor.id, `Updated announcement ${row.title}`)
    return row
  })
}

export const deleteAnnouncement = (req, res) =>
  act(req, res, 'announcements', (tx, actor) => {
    const row = tx.get('announcements', req.params.id)
    tx.remove('announcements', row.id)
    tx.log(actor.id, `Deleted announcement ${row.title}`)
  })

const biddingSchema = z.object({
  category: masterValue,
  item_name: text(150),
  description: optionalText(3000).default(''),
  quantity: z.number().int().min(1).max(100000).default(1),
})

function editableReservation(tx, actor, reservationId) {
  const entry = tx.get('bidding_entries', reservationId)
  if (entry.member_id !== actor.id && !can(tx, actor, 'bidding')) {
    fail(403, 'You can only change your own reservations')
  }
  return entry
}

export const saveReservation = (req, res) => {
  const body = parse(biddingSchema, req.body)
  return act(req, res, 'view_bidding', (tx, actor) => {
    if (!req.params.id) {
      validateMaster(tx, 'bidding_category', body.category)
      const row = tx.insert('bidding_entries', { ...body, member_id: actor.id })
      tx.log(actor.id, `Reserved ${row.item_name}`)
      return row
    }
    const existing = editableReservation(tx, actor, req.params.id)
    validateMaster(tx, 'bidding_category', body.category, existing.category)
    const row = tx.update('bidding_entries', existing.id, body)
    tx.log(actor.id, `Updated bidding reservation for ${row.item_name}`)
    return row
  })
}

export const deleteReservation = (req, res) =>
  act(req, res, 'view_bidding', (tx, actor) => {
    const entry = editableReservation(tx, actor, req.params.id)
    tx.remove('bidding_entries', entry.id)
    tx.log(actor.id, `Deleted bidding reservation for ${entry.item_name}`)
  })

const eventSchema = z.object({
  title: text(150),
  description: optionalText(3000).default(''),
  starts_at: date,
  category: masterValue,
  max_participants: z.coerce.number().int().min(1).max(10000),
  raid_team_id: optionalId,
})

export const createEvent = (req, res) => {
  const body = parse(eventSchema, req.body)
  return act(req, res, 'events', (tx, actor) => {
    validateMaster(tx, 'event_category', body.category)
    if (body.raid_team_id) tx.get('raid_teams', body.raid_team_id)
    const row = tx.insert('events', { ...body, created_by: actor.id })
    tx.log(actor.id, `Created event ${row.title}`)
    return row
  })
}

export const updateEvent = (req, res) => {
  const body = parse(eventSchema, req.body)
  return act(req, res, 'events', (tx, actor) => {
    validateMaster(tx, 'event_category', body.category, tx.get('events', req.params.id).category)
    if (body.raid_team_id) tx.get('raid_teams', body.raid_team_id)
    const count = tx.list('event_participants').filter((item) => item.event_id === req.params.id).length
    if (body.max_participants < count) fail(400, 'Capacity cannot be lower than the number of registered participants')
    const row = tx.update('events', req.params.id, body)
    tx.log(actor.id, `Updated event ${row.title}`)
    return row
  })
}

export const deleteEvent = (req, res) =>
  act(req, res, 'events', (tx, actor) => {
    const row = tx.get('events', req.params.id)
    tx.remove('events', row.id)
    tx.log(actor.id, `Deleted event ${row.title}`)
  })

export const registerForEvent = (req, res) =>
  act(req, res, 'view_events', (tx, actor) => {
    const event = tx.get('events', req.params.id)
    const participants = tx.list('event_participants').filter((item) => item.event_id === event.id)
    if (participants.some((item) => item.member_id === actor.id)) fail(409, 'You are already registered')
    if (participants.length >= event.max_participants) fail(400, 'This event is full')
    const row = tx.insert('event_participants', { event_id: event.id, member_id: actor.id })
    tx.log(actor.id, `Registered for ${event.title}`)
    return row
  })

export const cancelRegistration = (req, res) =>
  act(req, res, 'view_events', (tx, actor) => {
    const event = tx.get('events', req.params.id)
    const participant = tx.list('event_participants').find(
      (item) => item.event_id === event.id && item.member_id === actor.id,
    )
    if (!participant) fail(404, 'You are not registered for this event')
    tx.remove('event_participants', participant.id)
    tx.log(actor.id, `Cancelled registration for ${event.title}`)
  })

export const updateAttendance = (req, res) => {
  const body = parse(z.object({
    attendance: z.enum(['Registered', 'Present', 'Absent']),
  }), req.body)
  return act(req, res, 'events', (tx) => {
    const participant = tx.get('event_participants', req.params.participantId)
    if (participant.event_id !== req.params.id) fail(404, 'Participant not found')
    return tx.update('event_participants', participant.id, body)
  })
}

export const removeParticipant = (req, res) =>
  act(req, res, 'events', (tx) => {
    const participant = tx.get('event_participants', req.params.participantId)
    if (participant.event_id !== req.params.id) fail(404, 'Participant not found')
    tx.remove('event_participants', participant.id)
  })

let suggestionSecret = randomBytes(32)
let suggestionWindow = Date.now()
const suggestionCounts = new Map()

export const createSuggestion = async (req, res) => {
  const body = parse(z.object({
    title: text(150),
    message: text(3000),
  }), req.body)

  const initial = await readGuild(req.guildId)
  requirePermission(initial, currentMember(initial, req), 'view_suggestions')

  if (Date.now() - suggestionWindow >= 60 * 60 * 1000) {
    suggestionSecret = randomBytes(32)
    suggestionWindow = Date.now()
    suggestionCounts.clear()
  }
  const key = createHmac('sha256', suggestionSecret)
    .update(`${req.guildId}:${req.auth.memberId}`)
    .digest('hex')
  const count = suggestionCounts.get(key) ?? 0
  if (count >= 5) fail(429, 'Suggestion limit reached. Please try again later.')
  suggestionCounts.set(key, count + 1)

  try {
    const row = await addSuggestion(req.guildId, body)
    res.status(201).json(row)
  } catch {
    fail(500, 'Could not submit the suggestion')
  }
}

export const updateSuggestion = async (req, res) => {
  const body = parse(z.object({ status: z.enum(['New', 'Reviewed']) }), req.body)
  const tx = await readGuild(req.guildId)
  requirePermission(tx, currentMember(tx, req), 'suggestions')
  res.json(await changeSuggestion(req.guildId, req.params.id, body))
}

export const deleteSuggestion = async (req, res) => {
  const tx = await readGuild(req.guildId)
  requirePermission(tx, currentMember(tx, req), 'suggestions')
  await changeSuggestion(req.guildId, req.params.id, null)
  res.json({ ok: true })
}

export const createTopic = (req, res) => {
  const body = parse(z.object({ title: text(150), content: text(5000) }), req.body)
  return act(req, res, 'view_forum', (tx, actor) => {
    const row = tx.insert('forum_topics', { ...body, member_id: actor.id })
    tx.log(actor.id, `Created forum topic ${row.title}`)
    return row
  })
}

export const updateTopic = (req, res) => {
  const body = parse(z.object({
    title: text(150).optional(),
    content: text(5000).optional(),
    pinned: z.boolean().optional(),
    locked: z.boolean().optional(),
  }), req.body)
  return act(req, res, 'view_forum', (tx, actor) => {
    const topic = tx.get('forum_topics', req.params.id)
    const moderator = can(tx, actor, 'forum')
    if ((body.pinned !== undefined || body.locked !== undefined) && !moderator) {
      fail(403, 'Your guild rank does not allow pinning or locking topics')
    }
    if (body.title !== undefined || body.content !== undefined) {
      if (topic.member_id !== actor.id && !moderator) fail(403, 'You cannot edit this topic')
      if (topic.locked && !moderator) fail(403, 'This topic is locked')
    }
    return tx.update('forum_topics', topic.id, body)
  })
}

export const deleteTopic = (req, res) =>
  act(req, res, 'forum', (tx, actor) => {
    const topic = tx.get('forum_topics', req.params.id)
    tx.remove('forum_topics', topic.id)
    tx.log(actor.id, `Deleted forum topic ${topic.title}`)
  })

export const createReply = (req, res) => {
  const body = parse(z.object({ content: text(3000) }), req.body)
  return act(req, res, 'view_forum', (tx, actor) => {
    const topic = tx.get('forum_topics', req.params.id)
    if (topic.locked) fail(403, 'This topic is locked')
    const reply = tx.insert('forum_replies', {
      topic_id: topic.id,
      member_id: actor.id,
      content: body.content,
    })
    tx.update('forum_topics', topic.id, { last_activity_at: new Date().toISOString() })
    return reply
  })
}

export const deleteReply = (req, res) =>
  act(req, res, 'forum', (tx, actor) => {
    const reply = tx.get('forum_replies', req.params.replyId)
    if (reply.topic_id !== req.params.id) fail(404, 'Reply not found')
    tx.remove('forum_replies', reply.id)
    tx.log(actor.id, 'Removed a forum reply')
  })
