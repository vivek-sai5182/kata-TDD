import { Router } from 'express'
import Event from '../models/event.js'
import Booking from '../models/booking.js'
import mongoose from 'mongoose'
import { restrictTo } from '../utils/protect.js'
import { broadcast, broadcastSeats } from '../utils/seatStream.js'

export const eventsRouter = Router()

const MAX_CODE_ATTEMPTS = 5
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 25

// helper functions
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const readText = (value) => {
    if (value === undefined) return undefined
    if (typeof value !== 'string') return null
    const trimmed = value.trim()
    return trimmed === '' ? undefined : trimmed
}
const readPrice = (value) => {
    if (value === undefined || value === '') return undefined
    const n = Number(value)
    return Number.isFinite(n) && n >= 0 ? n : NaN
}
const readDate = (value) => {
    if (value === undefined || value === '') return undefined
    const d = new Date(value)
    return Number.isNaN(d.getTime()) ? NaN : d
}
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

// function to give a reason why booking failed
const rejectBooking = async (res, eventId, now) => {
    const event = await Event.findById(eventId).lean()

    if (!event) {
        return res.status(404).json({ message: 'Event not found' })
    }
    if (event.dateTime <= now) {
        return res.status(400).json({ message: 'This event has already started and cannot be booked' })
    }
    if (event.seatsAvailable === 0) {
        return res.status(400).json({ message: 'This event is sold out', seatsAvailable: 0 })
    }
    return res.status(400).json({
        message: `Only ${event.seatsAvailable} seat(s) left`,
        seatsAvailable: event.seatsAvailable,
    })
}

//admin routes: create, edit and delete an event and adding seats.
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
eventsRouter.delete('/:id', restrictTo('admin'), async (req, res) => {
    try {
        const { event, error } = await findEventWithCode(req.params.id, req.query.eventCode)
        if (error) {
            return res.status(error.status).json({ message: error.message })
        }

        const removed = await Booking.deleteMany({ event: event._id })
        await event.deleteOne()
        broadcast(event.eventCode, 'deleted', {})
        return res.status(200).json({
            status: 'success',
            message: 'Event deleted',
            bookingsRemoved: removed.deletedCount,
        })
    } catch (err) {
        return res.status(500).json({ message: 'Failed to delete event' })
    }
})

eventsRouter.post('/:id/add-seats', restrictTo('admin'), async (req, res) => {
    try {
        const { id } = req.params
        const { seats, eventCode } = req.body

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({ message: 'Invalid event id' })
        }
        if (!Number.isInteger(seats) || seats < 1) {
            return res.status(400).json({ message: 'Seats must be a whole number of at least 1' })
        }

        const { event, error } = await findEventWithCode(id, eventCode)
        if (error) {
            return res.status(error.status).json({ message: error.message })
        }

        // Adding seats to an event that has already started makes no sense
        if (event.dateTime <= new Date()) {
            return res.status(400).json({ message: 'Seats cannot be added to an event that has already started' })
        }

        // Atomic increment, so concurrent admin requests can't overwrite each other
        const updated = await Event.findByIdAndUpdate(
            event._id,
            { $inc: { seatsAvailable: seats } },
            { new: true }
        ).lean()
        broadcastSeats(updated.eventCode, updated.seatsAvailable)
        return res.status(200).json({
            status: 'success',
            message: `${seats} seat(s) added`,
            seatsAvailable: updated.seatsAvailable,
        })
    } catch (err) {
        return res.status(500).json({ message: 'Failed to add seats' })
    }
})

// displaying upcoming events in home with upto 20 events per page.  
// for user
eventsRouter.get('/', async (req, res) => {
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
// for admin
eventsRouter.get('/admin', restrictTo('admin'), async (req, res) => {
    try {
        const status = req.query.status === 'completed' ? 'completed' : 'upcoming'
        const page = toPositiveInt(req.query.page, 1)
        const limit = Math.min(toPositiveInt(req.query.limit, DEFAULT_LIMIT), MAX_LIMIT)

        const now = new Date()
        const upcoming = status === 'upcoming'

        const filter = { dateTime: upcoming ? { $gt: now } : { $lte: now } }
        const sort = { dateTime: upcoming ? 1 : -1, _id: upcoming ? 1 : -1 }

        const [events, total] = await Promise.all([
            Event.find(filter)
                .sort(sort)
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Event.countDocuments(filter),
        ])

        return res.status(200).json({
            status: 'success',
            listStatus: status,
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
//to display event details as a page in frontend(only for loggedin users)
eventsRouter.get('/by-code/:eventCode', async (req, res) => {
    try {
        const code = req.params.eventCode.trim().toUpperCase()
        const event = await Event.findOne({ eventCode: code }).lean()

        if (!event) {
            return res.status(404).json({ message: 'Event not found' })
        }

        const myBookings = await Booking.find({
            user: req.user._id,
            event: event._id,
            status: 'confirmed',
        })
            .sort({ bookedAt: 1, _id: 1 })
            .select('_id tickets bookedAt')
            .lean()

        const myTickets = myBookings.reduce((sum, b) => sum + b.tickets, 0)

        return res.status(200).json({
            status: 'success',
            event,
            myBookings,
            myTickets,
        })
    } catch (err) {
        return res.status(500).json({ message: 'Failed to fetch event' })
    }
})
// searching events based on attributes for user
eventsRouter.get('/search', async (req, res) => {
    try {
        const name = readText(req.query.name)
        const venue = readText(req.query.venue)
        const category = readText(req.query.category)
        const dateFrom = readDate(req.query.dateFrom)
        const dateTo = readDate(req.query.dateTo)
        const minPrice = readPrice(req.query.minPrice)
        const maxPrice = readPrice(req.query.maxPrice)

        if ([name, venue, category].includes(null)) {
            return res.status(400).json({ message: 'Search filters must be single text values' })
        }
        if (Number.isNaN(dateFrom) || Number.isNaN(dateTo)) {
            return res.status(400).json({ message: 'dateFrom and dateTo must be valid dates' })
        }
        if (Number.isNaN(minPrice) || Number.isNaN(maxPrice)) {
            return res.status(400).json({ message: 'minPrice and maxPrice must be numbers of 0 or more' })
        }
        if (dateFrom && dateTo && dateFrom > dateTo) {
            return res.status(400).json({ message: 'dateFrom must be before dateTo' })
        }
        if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
            return res.status(400).json({ message: 'minPrice must be less than or equal to maxPrice' })
        }

        const page = toPositiveInt(req.query.page, 1)
        const limit = Math.min(toPositiveInt(req.query.limit, DEFAULT_LIMIT), MAX_LIMIT)

        const now = new Date()

        const dateRange = { $gt: now }
        if (dateFrom) dateRange.$gte = dateFrom
        if (dateTo) dateRange.$lte = dateTo

        const filter = { dateTime: dateRange }

        if (name) filter.name = { $regex: escapeRegex(name), $options: 'i' }
        if (venue) filter.venue = { $regex: escapeRegex(venue), $options: 'i' }

        if (category) filter.category = category.toLowerCase()

        if (minPrice !== undefined || maxPrice !== undefined) {
            filter.ticketPrice = {}
            if (minPrice !== undefined) filter.ticketPrice.$gte = minPrice
            if (maxPrice !== undefined) filter.ticketPrice.$lte = maxPrice
        }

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
        return res.status(500).json({ message: 'Search failed' })
    }
})
//Booking events from user side.
eventsRouter.post('/:id/book', async (req, res) => {
    try {
        const { id } = req.params
        const { tickets } = req.body

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({ message: 'Invalid event id' })
        }
        if (!Number.isInteger(tickets) || tickets < 1) {
            return res.status(400).json({ message: 'Tickets must be a whole number of at least 1' })
        }

        const now = new Date()

        // One atomic step: a seat is booked only if it is unclaimed, so no 2 persons can take same seat. 
        const event = await Event.findOneAndUpdate(
            { _id: id, dateTime: { $gt: now }, seatsAvailable: { $gte: tickets } },
            { $inc: { seatsAvailable: -tickets } },
            { new: true }
        )

        if (!event) {
            return await rejectBooking(res, id, now)
        }

        try {
            const booking = await Booking.create({
                user: req.user._id,
                event: event._id,
                tickets,
                totalPrice: event.ticketPrice * tickets,
                bookedAt: now,
            })
            broadcastSeats(event.eventCode, event.seatsAvailable)
            return res.status(201).json({
                status: 'success',
                booking,
                seatsAvailable: event.seatsAvailable,
            })
        } catch (err) {
            // if booking didnt happen seats are updated back.
            await Event.updateOne({ _id: event._id }, { $inc: { seatsAvailable: tickets } })
            throw err
        }
    } catch (err) {
        if (err.name === 'ValidationError') {
            const message = Object.values(err.errors).map((e) => e.message).join(', ')
            return res.status(400).json({ message })
        }
        return res.status(500).json({ message: 'Booking failed' })
    }
})

