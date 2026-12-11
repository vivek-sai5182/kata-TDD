import { Router } from 'express'
import Event from '../models/event.js'
import mongoose from 'mongoose'
import { protect, restrictTo } from '../utils/protect.js'

export const eventsRouter = Router()

const MAX_CODE_ATTEMPTS = 5
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 25

// helper functions

const pickEventFields = (body) => {
    const { name, venue, category, dateTime, ticketPrice, seatsAvailable } = body
    return { name, venue, category, dateTime, ticketPrice, seatsAvailable }
}
const toPositiveInt = (value, fallback) => {
    const n = Number.parseInt(value, 10)
    return Number.isNaN(n) || n < 1 ? fallback : n
}
const findEventWithCode = async (id, eventCode) => {
    if (!mongoose.isValidObjectId(id)) {
        return { error: { status: 400, message: 'Invalid event id' } }
    }
    if (!eventCode) {
        return { error: { status: 400, message: 'Event code is required' } }
    }

    const event = await Event.findById(id)
    if (!event) {
        return { error: { status: 404, message: 'Event not found' } }
    }

    if (event.eventCode !== String(eventCode).trim().toUpperCase()) {
        return { error: { status: 400, message: 'Event code does not match this event' } }
    }

    return { event }
}

//admin routes: create, edit and delete an event
eventsRouter.post('/',restrictTo('admin'), async (req, res) => {
    try {
        const fields = pickEventFields(req.body)

        const start = new Date(fields.dateTime)
        if (Number.isNaN(start.getTime()) || start <= new Date()) {
            return res.status(400).json({ message: 'Date and time must be a valid future date' })
        }
        fields.dateTime = start

        for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt++) {
            try {
                const event = await Event.create(fields)
                return res.status(201).json({ status: 'success', event })
            } catch (err) {
                const codeTaken = err.code === 11000 && err.keyPattern?.eventCode
                if (!codeTaken) throw err
            }
        }

        return res.status(500).json({ message: 'Could not generate a unique event code. Please try again.' })
    } catch (err) {
        if (err.name === 'ValidationError') {
            const message = Object.values(err.errors).map((e) => e.message).join(', ')
            return res.status(400).json({ message })
        }
        return res.status(500).json({ message: 'Failed to create event' })
    }
})
eventsRouter.put('/:id',restrictTo('admin'), async (req, res) => {
    try {
        const { eventCode, ...body } = req.body
        const { event, error } = await findEventWithCode(req.params.id, eventCode)
        if (error) {
            return res.status(error.status).json({ message: error.message })
        }
        if (event.dateTime <= new Date()) {
            return res.status(400).json({ message: 'Events that have already started cannot be edited' })
        }
        if (body.dateTime !== undefined) {
            const start = new Date(body.dateTime)
            if (Number.isNaN(start.getTime()) || start <= new Date()) {
                return res.status(400).json({ message: 'Date and time must be a valid future date' })
            }
            event.dateTime = start
        }

        for (const field of ['name', 'venue', 'category', 'ticketPrice']) {
            if (body[field] !== undefined) {
                event[field] = body[field]
            }
        }

        await event.save()

        return res.status(200).json({ status: 'success', event })
    } catch (err) {
        if (err.name === 'ValidationError') {
            const message = Object.values(err.errors).map((e) => e.message).join(', ')
            return res.status(400).json({ message })
        }
        return res.status(500).json({ message: 'Failed to update event' })
    }
})
eventsRouter.delete('/:id',restrictTo('admin'), async (req, res) => {
    try {
        const { event, error } = await findEventWithCode(req.params.id, req.query.eventCode)
        if (error) {
            return res.status(error.status).json({ message: error.message })
        }

        await event.deleteOne()

        return res.status(200).json({ status: 'success', message: 'Event deleted' })
    } catch (err) {
        return res.status(500).json({ message: 'Failed to delete event' })
    }
})

// displaying upcoming events in home with upto 20 events per page.  
eventsRouter.get('/', protect, async (req, res) => {
    try {
        const page = toPositiveInt(req.query.page, 1)
        const limit = Math.min(toPositiveInt(req.query.limit, DEFAULT_LIMIT), MAX_LIMIT)
        
        const now = new Date()
        const filter = { dateTime: { $gt: now } }

        const [events, total] = await Promise.all([
            Event.find(filter)
                .sort({ dateTime: 1, _id: 1 }) 
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Event.countDocuments(filter),
        ])

        return res.status(200).json({
            status: 'success',
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
            events,
        })
    } catch (err) {
        return res.status(500).json({ message: 'Failed to fetch events' })
    }
})