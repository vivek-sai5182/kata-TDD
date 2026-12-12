import request from 'supertest'
import mongoose from 'mongoose'
import dotenv from 'dotenv'
import app from '../src/app.js'
import User from '../src/models/user.js'
import Event from '../src/models/event.js'
import Booking from '../src/models/booking.js'
import { signToken } from '../src/utils/protect.js'

dotenv.config({ quiet: true })

const DAY = 24 * 60 * 60 * 1000
const futureDate = (days = 1) => new Date(Date.now() + days * DAY)
const pastDate = (days = 1) => new Date(Date.now() - days * DAY)

// Creates a user with the given role and returns the user and a token for it
const makeAuth = async (userRole = 'user') => {
    const email = `b${Date.now()}${Math.floor(Math.random() * 1e9)}@test.com`
    const user = await User.create({ username: 'tester', email, password: 'secret123', userRole })
    return { user, token: signToken(user) }
}

const makeEvent = (overrides = {}) =>
    Event.create({
        name: 'Rock Night',
        venue: 'Main Arena',
        category: 'concert',
        dateTime: futureDate(),
        ticketPrice: 500,
        seatsAvailable: 100,
        ...overrides,
    })

const book = (eventId, tickets, token) =>
    request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${token}`)
        .send({ tickets })

const cancel = (bookingId, token, tickets = 1) =>
    request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .send({ tickets })

const myBookings = (token) =>
    request(app).get('/api/bookings/me').set('Authorization', `Bearer ${token}`)

const seatsOf = async (eventId) => (await Event.findById(eventId)).seatsAvailable

beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_TEST_URI)
})

beforeEach(async () => {
    await Booking.deleteMany({})
    await Event.deleteMany({})
    await User.deleteMany({})
})

afterAll(async () => {
    await mongoose.connection.close()
})

// ===========================================================================
describe('POST /api/events/:id/book', () => {
    let event
    let auth

    beforeEach(async () => {
        event = await makeEvent({ seatsAvailable: 10, ticketPrice: 500 })
        auth = await makeAuth()
    })

    describe('authentication', () => {
        it('returns 401 when no token is sent', async () => {
            const res = await request(app)
                .post(`/api/events/${event._id}/book`)
                .send({ tickets: 1 })

            expect(res.status).toBe(401)
            expect(await Booking.countDocuments()).toBe(0)
        })

        it('returns 401 for a forged token and does not touch the seats', async () => {
            const res = await request(app)
                .post(`/api/events/${event._id}/book`)
                .set('Authorization', 'Bearer not-a-real-token')
                .send({ tickets: 1 })

            expect(res.status).toBe(401)
            expect(await seatsOf(event._id)).toBe(10)
        })
    })

    describe('input validation', () => {
        it('returns 400 for an event id that is not a valid ObjectId', async () => {
            const res = await book('not-an-id', 1, auth.token)

            expect(res.status).toBe(400)
            expect(res.body.message).toMatch(/invalid event id/i)
        })

        it('returns 400 when tickets is missing', async () => {
            const res = await request(app)
                .post(`/api/events/${event._id}/book`)
                .set('Authorization', `Bearer ${auth.token}`)
                .send({})

            expect(res.status).toBe(400)
            expect(await seatsOf(event._id)).toBe(10)
        })

        it('returns 400 for zero tickets', async () => {
            const res = await book(event._id, 0, auth.token)

            expect(res.status).toBe(400)
            expect(await seatsOf(event._id)).toBe(10)
        })

        it('returns 400 for negative tickets', async () => {
            const res = await book(event._id, -3, auth.token)

            expect(res.status).toBe(400)
            expect(await seatsOf(event._id)).toBe(10)
        })

        it('returns 400 for a fractional ticket count', async () => {
            const res = await book(event._id, 1.5, auth.token)

            expect(res.status).toBe(400)
        })

        it('returns 400 when tickets is sent as a string', async () => {
            const res = await book(event._id, '2', auth.token)

            expect(res.status).toBe(400)
            expect(await seatsOf(event._id)).toBe(10)
        })

        it('returns 400 when tickets is an array or object', async () => {
            const asArray = await book(event._id, [1, 2], auth.token)
            const asObject = await book(event._id, { n: 1 }, auth.token)

            expect(asArray.status).toBe(400)
            expect(asObject.status).toBe(400)
        })
    })

    describe('event checks', () => {
        it('returns 404 for an event that does not exist', async () => {
            const res = await book(new mongoose.Types.ObjectId(), 1, auth.token)

            expect(res.status).toBe(404)
            expect(res.body.message).toMatch(/not found/i)
        })

        it('returns 400 for an event that has already started', async () => {
            const started = await makeEvent({ dateTime: pastDate(1), seatsAvailable: 10 })

            const res = await book(started._id, 1, auth.token)

            expect(res.status).toBe(400)
            expect(res.body.message).toMatch(/already started/i)
            expect(await seatsOf(started._id)).toBe(10)
            expect(await Booking.countDocuments()).toBe(0)
        })

        it('returns 400 for an event whose start time has just passed', async () => {
            const justPassed = await makeEvent({ dateTime: new Date(Date.now() - 1000), seatsAvailable: 5 })

            const res = await book(justPassed._id, 1, auth.token)

            expect(res.status).toBe(400)
        })

        it('returns 400 when the event is sold out', async () => {
            const soldOut = await makeEvent({ seatsAvailable: 0 })

            const res = await book(soldOut._id, 1, auth.token)

            expect(res.status).toBe(400)
            expect(res.body.message).toMatch(/sold out/i)
            expect(res.body.seatsAvailable).toBe(0)
        })
    })

    describe('successful booking', () => {
        it('returns 201 with the booking and the new seat count', async () => {
            const res = await book(event._id, 2, auth.token)

            expect(res.status).toBe(201)
            expect(res.body.status).toBe('success')
            expect(res.body.booking.tickets).toBe(2)
            expect(res.body.seatsAvailable).toBe(8)
        })

        it('reduces seatsAvailable by exactly the tickets booked', async () => {
            await book(event._id, 3, auth.token)

            expect(await seatsOf(event._id)).toBe(7)
        })

        it('stores the booking with user, event, tickets, total price and status', async () => {
            const res = await book(event._id, 2, auth.token)
            const stored = await Booking.findById(res.body.booking._id)

            expect(stored.user.toString()).toBe(auth.user._id.toString())
            expect(stored.event.toString()).toBe(event._id.toString())
            expect(stored.tickets).toBe(2)
            expect(stored.totalPrice).toBe(1000)
            expect(stored.status).toBe('confirmed')
        })

        it('stores bookedAt as a Date close to the current time', async () => {
            const before = Date.now()
            const res = await book(event._id, 1, auth.token)
            const stored = await Booking.findById(res.body.booking._id)

            expect(stored.bookedAt).toBeInstanceOf(Date)
            expect(stored.bookedAt.getTime()).toBeGreaterThanOrEqual(before - 1000)
            expect(stored.bookedAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000)
        })

        it('uses the ticket price at the time of booking for totalPrice', async () => {
            await book(event._id, 2, auth.token)
            await Event.updateOne({ _id: event._id }, { ticketPrice: 9999 })

            const stored = await Booking.findOne({ event: event._id })
            expect(stored.totalPrice).toBe(1000)
        })

        it('allows booking every remaining seat', async () => {
            const res = await book(event._id, 10, auth.token)

            expect(res.status).toBe(201)
            expect(await seatsOf(event._id)).toBe(0)
        })

        it('records a free event as a zero-priced booking', async () => {
            const free = await makeEvent({ ticketPrice: 0, seatsAvailable: 5 })

            const res = await book(free._id, 2, auth.token)
            const stored = await Booking.findById(res.body.booking._id)

            expect(res.status).toBe(201)
            expect(stored.totalPrice).toBe(0)
        })

        it('lets the same user book the same event more than once', async () => {
            await book(event._id, 1, auth.token)
            const second = await book(event._id, 2, auth.token)

            expect(second.status).toBe(201)
            expect(await seatsOf(event._id)).toBe(7)
            expect(await Booking.countDocuments({ user: auth.user._id })).toBe(2)
        })

        it('ignores totalPrice, status and user sent by the client', async () => {
            const other = await makeAuth()
            const res = await request(app)
                .post(`/api/events/${event._id}/book`)
                .set('Authorization', `Bearer ${auth.token}`)
                .send({ tickets: 1, totalPrice: 1, status: 'cancelled', user: other.user._id })

            expect(res.status).toBe(201)
            const stored = await Booking.findById(res.body.booking._id)
            expect(stored.totalPrice).toBe(500)
            expect(stored.status).toBe('confirmed')
            expect(stored.user.toString()).toBe(auth.user._id.toString())
        })
    })

    describe('over-booking', () => {
        it('returns 400 when tickets exceed the seats left', async () => {
            const res = await book(event._id, 11, auth.token)

            expect(res.status).toBe(400)
            expect(res.body.message).toMatch(/only 10 seat/i)
            expect(res.body.seatsAvailable).toBe(10)
        })

        it('leaves seatsAvailable unchanged when a booking is rejected', async () => {
            await book(event._id, 50, auth.token)

            expect(await seatsOf(event._id)).toBe(10)
        })

        it('stores no booking when a request is rejected', async () => {
            await book(event._id, 50, auth.token)

            expect(await Booking.countDocuments()).toBe(0)
        })

        it('rejects a second booking that would exceed what remains', async () => {
            await book(event._id, 8, auth.token)
            const res = await book(event._id, 3, auth.token)

            expect(res.status).toBe(400)
            expect(await seatsOf(event._id)).toBe(2)
        })
    })

    describe('race conditions', () => {
        it('lets only one of two users take the last seat', async () => {
            const last = await makeEvent({ seatsAvailable: 1 })
            const a = await makeAuth()
            const b = await makeAuth()

            const [r1, r2] = await Promise.all([book(last._id, 1, a.token), book(last._id, 1, b.token)])

            expect([r1.status, r2.status].sort()).toEqual([201, 400])
            expect(await seatsOf(last._id)).toBe(0)
            expect(await Booking.countDocuments({ event: last._id, status: 'confirmed' })).toBe(1)
        })

        it('never sells more seats than exist when many users book at once', async () => {
            const limited = await makeEvent({ seatsAvailable: 5 })
            const users = await Promise.all(Array.from({ length: 10 }, () => makeAuth()))

            const results = await Promise.all(users.map((u) => book(limited._id, 1, u.token)))

            const successes = results.filter((r) => r.status === 201).length
            expect(successes).toBe(5)
            expect(await seatsOf(limited._id)).toBe(0)
        })

        it('keeps booked tickets plus remaining seats equal to the original total', async () => {
            const limited = await makeEvent({ seatsAvailable: 7 })
            const users = await Promise.all(Array.from({ length: 6 }, () => makeAuth()))

            await Promise.all(users.map((u, i) => book(limited._id, (i % 3) + 1, u.token)))

            const bookings = await Booking.find({ event: limited._id, status: 'confirmed' })
            const booked = bookings.reduce((sum, b) => sum + b.tickets, 0)
            const remaining = await seatsOf(limited._id)
            expect(booked + remaining).toBe(7)
        })
    })
})

// ===========================================================================
describe('GET /api/bookings/me', () => {
    let auth
    let event

    beforeEach(async () => {
        auth = await makeAuth()
        event = await makeEvent({ name: 'Mine', seatsAvailable: 50, ticketPrice: 200 })
    })

    it('returns 401 when no token is sent', async () => {
        const res = await request(app).get('/api/bookings/me')

        expect(res.status).toBe(401)
    })

    it('returns 401 for a forged token', async () => {
        const res = await request(app)
            .get('/api/bookings/me')
            .set('Authorization', 'Bearer forged.token.value')

        expect(res.status).toBe(401)
    })

    it('returns an empty list with total 0 when the user has no bookings', async () => {
        const res = await myBookings(auth.token)

        expect(res.status).toBe(200)
        expect(res.body.bookings).toEqual([])
        expect(res.body.total).toBe(0)
    })

    it('returns only the logged-in user\'s bookings', async () => {
        const other = await makeAuth()
        await book(event._id, 1, auth.token)
        await book(event._id, 2, other.token)

        const res = await myBookings(auth.token)

        expect(res.body.total).toBe(1)
        expect(res.body.bookings).toHaveLength(1)
        expect(res.body.bookings[0].user).toBe(auth.user._id.toString())
    })

    it('does not show another user\'s bookings even for the same event', async () => {
        const other = await makeAuth()
        await book(event._id, 4, other.token)

        const res = await myBookings(auth.token)

        expect(res.body.bookings).toEqual([])
    })

    it('lists the latest booking first', async () => {
        const older = await Booking.create({
            user: auth.user._id, event: event._id, tickets: 1, totalPrice: 200,
            bookedAt: pastDate(3),
        })
        const newest = await Booking.create({
            user: auth.user._id, event: event._id, tickets: 1, totalPrice: 200,
            bookedAt: pastDate(1),
        })
        const middle = await Booking.create({
            user: auth.user._id, event: event._id, tickets: 1, totalPrice: 200,
            bookedAt: pastDate(2),
        })

        const res = await myBookings(auth.token)
        const ids = res.body.bookings.map((b) => b._id)

        expect(ids).toEqual([newest._id.toString(), middle._id.toString(), older._id.toString()])
    })

    it('shows cancelled bookings with their status', async () => {
        const booking = await Booking.create({
            user: auth.user._id, event: event._id, tickets: 1, totalPrice: 200,
            status: 'cancelled',
        })

        const res = await myBookings(auth.token)

        expect(res.body.bookings.map((b) => b._id)).toContain(booking._id.toString())
        expect(res.body.bookings[0].status).toBe('cancelled')
    })

    it('includes the event name, venue, category and date', async () => {
        await book(event._id, 1, auth.token)

        const res = await myBookings(auth.token)
        const linked = res.body.bookings[0].event

        expect(linked.name).toBe('Mine')
        expect(linked.venue).toBe('Main Arena')
        expect(linked.category).toBe('concert')
        expect(linked.dateTime).toBeDefined()
    })

    it('does not expose the event code to the user', async () => {
        await book(event._id, 1, auth.token)

        const res = await myBookings(auth.token)

        expect(res.body.bookings[0].event.eventCode).toBeUndefined()
    })

    it('does not expose the user\'s password or email', async () => {
        await book(event._id, 1, auth.token)

        const res = await myBookings(auth.token)
        const body = JSON.stringify(res.body)

        expect(body).not.toContain('secret123')
        expect(body).not.toContain(auth.user.email)
    })
})

// ===========================================================================
describe('partial cancellation', () => {
    let event
    let owner
    let booking

    beforeEach(async () => {
        event = await makeEvent({ seatsAvailable: 10, ticketPrice: 500 })
        owner = await makeAuth()
        const res = await book(event._id, 5, owner.token)
        booking = res.body.booking
    })

    it('cancels some tickets and keeps the booking confirmed with fewer tickets', async () => {
        const res = await cancel(booking._id, owner.token, 2)
        const stored = await Booking.findById(booking._id)

        expect(res.status).toBe(200)
        expect(stored.status).toBe('confirmed')
        expect(stored.tickets).toBe(3)
    })

    it('reduces totalPrice in line with the remaining tickets', async () => {
        await cancel(booking._id, owner.token, 2)

        const stored = await Booking.findById(booking._id)
        expect(stored.totalPrice).toBe(1500)
    })

    it('returns exactly the cancelled tickets to seatsAvailable', async () => {
        const res = await cancel(booking._id, owner.token, 2)

        expect(res.body.seatsAvailable).toBe(7)
        expect(await seatsOf(event._id)).toBe(7)
    })

    it('marks the booking cancelled when every ticket is cancelled', async () => {
        await cancel(booking._id, owner.token, 2)
        await cancel(booking._id, owner.token, 3)

        const stored = await Booking.findById(booking._id)
        expect(stored.status).toBe('cancelled')
        expect(await seatsOf(event._id)).toBe(10)
    })

    it('rejects cancelling more tickets than the booking holds', async () => {
        const res = await cancel(booking._id, owner.token, 6)

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/5 ticket/i)
        expect(await seatsOf(event._id)).toBe(5)
        expect((await Booking.findById(booking._id)).tickets).toBe(5)
    })

    it('rejects cancelling zero tickets', async () => {
        const res = await cancel(booking._id, owner.token, 0)

        expect(res.status).toBe(400)
        expect(await seatsOf(event._id)).toBe(5)
    })

    it('rejects negative and fractional counts', async () => {
        const negative = await cancel(booking._id, owner.token, -1)
        const fractional = await cancel(booking._id, owner.token, 1.5)

        expect(negative.status).toBe(400)
        expect(fractional.status).toBe(400)
        expect((await Booking.findById(booking._id)).tickets).toBe(5)
    })

    it('rejects a count sent as a string', async () => {
        const res = await cancel(booking._id, owner.token, '2')

        expect(res.status).toBe(400)
    })

    it('allows a second partial cancel up to what is left', async () => {
        await cancel(booking._id, owner.token, 2)
        const res = await cancel(booking._id, owner.token, 3)

        expect(res.status).toBe(200)
        expect((await Booking.findById(booking._id)).status).toBe('cancelled')
    })

    it('rejects a second cancel that asks for more than what is left', async () => {
        await cancel(booking._id, owner.token, 2)
        const res = await cancel(booking._id, owner.token, 4)

        expect(res.status).toBe(400)
        expect(await seatsOf(event._id)).toBe(7)
    })

    it('never returns more seats than were booked, even when two partial cancels run at once', async () => {
        const results = await Promise.all([
            cancel(booking._id, owner.token, 3),
            cancel(booking._id, owner.token, 3),
        ])

        const successes = results.filter((r) => r.status === 200).length
        const seats = await seatsOf(event._id)
        expect(successes).toBe(1)
        expect(seats).toBe(8)
        expect((await Booking.findById(booking._id)).tickets).toBe(2)
    })

    it('keeps the price per ticket the same after a partial cancel', async () => {
        await cancel(booking._id, owner.token, 2)

        const stored = await Booking.findById(booking._id)
        expect(stored.totalPrice / stored.tickets).toBe(500)
    })
})
// ===========================================================================
describe('Cross-route rules', () => {
    it('removes an event\'s bookings when an admin deletes the event', async () => {
        const admin = await makeAuth('admin')
        const event = await makeEvent({ seatsAvailable: 10 })
        const buyer = await makeAuth()
        await book(event._id, 2, buyer.token)

        await request(app)
            .delete(`/api/events/${event._id}`)
            .set('Authorization', `Bearer ${admin.token}`)
            .query({ eventCode: event.eventCode })

        expect(await Booking.countDocuments({ event: event._id })).toBe(0)
    })

    it('does not show a deleted event\'s bookings in My Bookings', async () => {
        const admin = await makeAuth('admin')
        const event = await makeEvent({ seatsAvailable: 10 })
        const buyer = await makeAuth()
        await book(event._id, 2, buyer.token)

        await request(app)
            .delete(`/api/events/${event._id}`)
            .set('Authorization', `Bearer ${admin.token}`)
            .query({ eventCode: event.eventCode })

        const res = await myBookings(buyer.token)
        expect(res.body.bookings).toEqual([])
    })

    it('does not let a user book an event that an admin has deleted', async () => {
        const admin = await makeAuth('admin')
        const event = await makeEvent({ seatsAvailable: 10 })
        const buyer = await makeAuth()

        await request(app)
            .delete(`/api/events/${event._id}`)
            .set('Authorization', `Bearer ${admin.token}`)
            .query({ eventCode: event.eventCode })

        const res = await book(event._id, 1, buyer.token)
        expect(res.status).toBe(404)
    })
})