import request from 'supertest'
import mongoose from 'mongoose'
import dotenv from 'dotenv'
import app from '../src/app.js'
import User from '../src/models/user.js'
import Event from '../src/models/event.js'
import Booking from '../src/models/booking.js'
import { signToken } from '../src/utils/protect.js'

dotenv.config()

const API = '/api/events'

const daysFromNow = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000)
const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000)

let adminToken
let userToken
let userId

// Creates an event directly in the database, so tests can set past dates
const createEvent = (overrides = {}) =>
    Event.create({
        name: 'Rock Night',
        venue: 'Hall A',
        category: 'concert',
        dateTime: daysFromNow(3),
        ticketPrice: 100,
        seatsAvailable: 10,
        ...overrides,
    })

beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_TEST_URI)
})

beforeEach(async () => {
    await Promise.all([Event.deleteMany({}), Booking.deleteMany({}), User.deleteMany({})])

    const admin = await User.create({
        username: 'admin',
        email: 'admin@test.com',
        password: 'secret123',
        userRole: 'admin',
    })
    const user = await User.create({
        username: 'user',
        email: 'user@test.com',
        password: 'secret123',
    })

    adminToken = signToken(admin)
    userToken = signToken(user)
    userId = user._id
})

afterAll(async () => {
    await mongoose.connection.close()
})

// ---------------------------------------------------------------------------
describe('POST /api/events', () => {
    const validEvent = () => ({
        name: 'Jazz Evening',
        venue: 'Hall B',
        category: 'concert',
        dateTime: daysFromNow(5).toISOString(),
        ticketPrice: 250,
        seatsAvailable: 40,
    })

    it('returns 401 when no token is sent', async () => {
        const res = await request(app).post(API).send(validEvent())
        expect(res.status).toBe(401)
    })

    it('returns 403 for a logged-in user who is not an admin', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${userToken}`)
            .send(validEvent())
        expect(res.status).toBe(403)
    })

    it('creates an event for an admin and generates a 7-character event code', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent())

        expect(res.status).toBe(201)
        expect(res.body.event.name).toBe('Jazz Evening')
        expect(res.body.event.eventCode).toMatch(/^[A-Z0-9]{7}$/)
    })

    it('ignores an eventCode sent by the client', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ ...validEvent(), eventCode: 'MYCODE1' })

        expect(res.status).toBe(201)
        expect(res.body.event.eventCode).not.toBe('MYCODE1')
    })

    it('returns 400 when name is missing', async () => {
        const { name, ...body } = validEvent()
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(body)
        expect(res.status).toBe(400)
    })

    it('returns 400 when dateTime is in the past', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ ...validEvent(), dateTime: daysAgo(1).toISOString() })
        expect(res.status).toBe(400)
    })

    it('returns 400 for a negative ticket price', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ ...validEvent(), ticketPrice: -5 })
        expect(res.status).toBe(400)
    })

    it('returns 400 for a fractional number of seats', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ ...validEvent(), seatsAvailable: 2.5 })
        expect(res.status).toBe(400)
    })
})

// ---------------------------------------------------------------------------
describe('GET /api/events', () => {
    it('returns only upcoming events, soonest first', async () => {
        await createEvent({ name: 'Later', dateTime: daysFromNow(10) })
        await createEvent({ name: 'Sooner', dateTime: daysFromNow(2) })
        await createEvent({ name: 'Already over', dateTime: daysAgo(1) })

        const res = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)

        expect(res.status).toBe(200)
        expect(res.body.total).toBe(2)
        expect(res.body.events.map((e) => e.name)).toEqual(['Sooner', 'Later'])
    })

    it('returns 401 without a token', async () => {
        const res = await request(app).get(API)
        expect(res.status).toBe(401)
    })
})

// ---------------------------------------------------------------------------
describe('GET /api/events/search', () => {
    beforeEach(async () => {
        await createEvent({ name: 'Rock Night', venue: 'Hall A', category: 'concert', ticketPrice: 100, dateTime: daysFromNow(2) })
        await createEvent({ name: 'Tech Talk', venue: 'Main Stage', category: 'conference', ticketPrice: 500, dateTime: daysFromNow(5) })
        await createEvent({ name: 'Old Rock', venue: 'Hall A', category: 'concert', ticketPrice: 80, dateTime: daysAgo(2) })
    })

    const search = (query) =>
        request(app).get(`${API}/search`).set('Authorization', `Bearer ${userToken}`).query(query)

    it('matches name ignoring case and returns only upcoming events', async () => {
        const res = await search({ name: 'rock' })
        expect(res.status).toBe(200)
        expect(res.body.events.map((e) => e.name)).toEqual(['Rock Night'])
    })

    it('matches venue', async () => {
        const res = await search({ venue: 'main' })
        expect(res.body.events.map((e) => e.name)).toEqual(['Tech Talk'])
    })

    it('matches category regardless of case', async () => {
        const res = await search({ category: 'CONFERENCE' })
        expect(res.body.events.map((e) => e.name)).toEqual(['Tech Talk'])
    })

    it('filters by price range', async () => {
        const res = await search({ minPrice: 200, maxPrice: 1000 })
        expect(res.body.events.map((e) => e.name)).toEqual(['Tech Talk'])
    })

    it('filters by date range', async () => {
        const from = daysFromNow(4).toISOString()
        const to = daysFromNow(6).toISOString()
        const res = await search({ dateFrom: from, dateTo: to })
        expect(res.body.events.map((e) => e.name)).toEqual(['Tech Talk'])
    })

    it('treats regex characters in the name as plain text', async () => {
        const res = await search({ name: 'Rock.*' })
        expect(res.body.total).toBe(0)
    })

    it('returns 400 when a text filter is sent twice', async () => {
        const res = await search({ name: ['rock', 'talk'] })
        expect(res.status).toBe(400)
    })

    it('returns 400 when minPrice is greater than maxPrice', async () => {
        const res = await search({ minPrice: 900, maxPrice: 100 })
        expect(res.status).toBe(400)
    })

    it('returns 400 for an invalid date', async () => {
        const res = await search({ dateFrom: 'not-a-date' })
        expect(res.status).toBe(400)
    })
})

// ---------------------------------------------------------------------------
describe('GET /api/events/admin', () => {
    it('returns 403 for a non-admin user', async () => {
        const res = await request(app)
            .get(`${API}/admin`)
            .set('Authorization', `Bearer ${userToken}`)
        expect(res.status).toBe(403)
    })

    it('lists upcoming events by default', async () => {
        await createEvent({ name: 'Future', dateTime: daysFromNow(2) })
        await createEvent({ name: 'Past', dateTime: daysAgo(2) })

        const res = await request(app)
            .get(`${API}/admin`)
            .set('Authorization', `Bearer ${adminToken}`)

        expect(res.body.listStatus).toBe('upcoming')
        expect(res.body.events.map((e) => e.name)).toEqual(['Future'])
    })

    it('lists completed events when status=completed', async () => {
        await createEvent({ name: 'Future', dateTime: daysFromNow(2) })
        await createEvent({ name: 'Past', dateTime: daysAgo(2) })

        const res = await request(app)
            .get(`${API}/admin`)
            .query({ status: 'completed' })
            .set('Authorization', `Bearer ${adminToken}`)

        expect(res.body.listStatus).toBe('completed')
        expect(res.body.events.map((e) => e.name)).toEqual(['Past'])
    })
})

// ---------------------------------------------------------------------------
describe('GET /api/events/by-code/:eventCode', () => {
    it('returns 404 for a code that does not exist', async () => {
        const res = await request(app)
            .get(`${API}/by-code/ZZ99999`)
            .set('Authorization', `Bearer ${userToken}`)
        expect(res.status).toBe(404)
    })

    it('returns the event with myTickets 0 when the user has no bookings', async () => {
        const event = await createEvent()

        const res = await request(app)
            .get(`${API}/by-code/${event.eventCode}`)
            .set('Authorization', `Bearer ${userToken}`)

        expect(res.status).toBe(200)
        expect(res.body.event.name).toBe('Rock Night')
        expect(res.body.myTickets).toBe(0)
    })

    it('accepts the code in lowercase and counts only the user\'s confirmed tickets', async () => {
        const event = await createEvent()
        await Booking.create({ user: userId, event: event._id, tickets: 3, totalPrice: 300 })

        const res = await request(app)
            .get(`${API}/by-code/${event.eventCode.toLowerCase()}`)
            .set('Authorization', `Bearer ${userToken}`)

        expect(res.body.myTickets).toBe(3)
    })
})

// ---------------------------------------------------------------------------
describe('PUT /api/events/:id', () => {
    it('returns 403 for a non-admin user', async () => {
        const event = await createEvent()
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ eventCode: event.eventCode, name: 'Changed' })
        expect(res.status).toBe(403)
    })

    it('returns 400 when the event code is missing', async () => {
        const event = await createEvent()
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ name: 'Changed' })
        expect(res.status).toBe(400)
    })

    it('returns 400 when the event code does not match', async () => {
        const event = await createEvent()
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: 'WRONG00', name: 'Changed' })
        expect(res.status).toBe(400)
    })

    it('updates the sent fields and ignores seatsAvailable', async () => {
        const event = await createEvent({ seatsAvailable: 10 })
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, name: 'Changed', seatsAvailable: 999 })

        expect(res.status).toBe(200)
        expect(res.body.event.name).toBe('Changed')
        expect(res.body.event.seatsAvailable).toBe(10)
    })

    it('returns 400 when the event has already started', async () => {
        const event = await createEvent({ dateTime: daysAgo(1) })
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, name: 'Changed' })
        expect(res.status).toBe(400)
    })
})

// ---------------------------------------------------------------------------
describe('DELETE /api/events/:id', () => {
    it('returns 400 when the eventCode query is missing', async () => {
        const event = await createEvent()
        const res = await request(app)
            .delete(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
        expect(res.status).toBe(400)
    })

    it('returns 403 for a non-admin user', async () => {
        const event = await createEvent()
        const res = await request(app)
            .delete(`${API}/${event._id}`)
            .query({ eventCode: event.eventCode })
            .set('Authorization', `Bearer ${userToken}`)
        expect(res.status).toBe(403)
    })

    it('deletes the event and its bookings', async () => {
        const event = await createEvent()
        await Booking.create({ user: userId, event: event._id, tickets: 2, totalPrice: 200 })

        const res = await request(app)
            .delete(`${API}/${event._id}`)
            .query({ eventCode: event.eventCode })
            .set('Authorization', `Bearer ${adminToken}`)

        expect(res.status).toBe(200)
        expect(res.body.bookingsRemoved).toBe(1)
        expect(await Event.countDocuments({ _id: event._id })).toBe(0)
        expect(await Booking.countDocuments({ event: event._id })).toBe(0)
    })
})

// ---------------------------------------------------------------------------
describe('POST /api/events/:id/add-seats', () => {
    it('returns 403 for a non-admin user', async () => {
        const event = await createEvent()
        const res = await request(app)
            .post(`${API}/${event._id}/add-seats`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ seats: 5, eventCode: event.eventCode })
        expect(res.status).toBe(403)
    })

    it('returns 400 when seats is zero', async () => {
        const event = await createEvent()
        const res = await request(app)
            .post(`${API}/${event._id}/add-seats`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ seats: 0, eventCode: event.eventCode })
        expect(res.status).toBe(400)
    })

    it('returns 400 when the event code does not match', async () => {
        const event = await createEvent()
        const res = await request(app)
            .post(`${API}/${event._id}/add-seats`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ seats: 5, eventCode: 'WRONG00' })
        expect(res.status).toBe(400)
    })

    it('adds seats to the event', async () => {
        const event = await createEvent({ seatsAvailable: 10 })
        const res = await request(app)
            .post(`${API}/${event._id}/add-seats`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ seats: 5, eventCode: event.eventCode })

        expect(res.status).toBe(200)
        expect(res.body.seatsAvailable).toBe(15)
    })

    it('returns 400 when the event has already started', async () => {
        const event = await createEvent({ dateTime: daysAgo(1) })
        const res = await request(app)
            .post(`${API}/${event._id}/add-seats`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ seats: 5, eventCode: event.eventCode })
        expect(res.status).toBe(400)
    })
})

// ---------------------------------------------------------------------------
describe('POST /api/events/:id/book', () => {
    const book = (eventId, tickets) =>
        request(app)
            .post(`${API}/${eventId}/book`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ tickets })

    it('books tickets, reduces seats and stores the total price', async () => {
        const event = await createEvent({ ticketPrice: 100, seatsAvailable: 10 })
        const res = await book(event._id, 3)

        expect(res.status).toBe(201)
        expect(res.body.booking.totalPrice).toBe(300)
        expect(res.body.seatsAvailable).toBe(7)

        const stored = await Event.findById(event._id).lean()
        expect(stored.seatsAvailable).toBe(7)
    })

    it('returns 400 when tickets exceed the seats left and leaves seats unchanged', async () => {
        const event = await createEvent({ seatsAvailable: 2 })
        const res = await book(event._id, 3)

        expect(res.status).toBe(400)
        expect((await Event.findById(event._id).lean()).seatsAvailable).toBe(2)
    })

    it('returns 400 when the event is sold out', async () => {
        const event = await createEvent({ seatsAvailable: 0 })
        const res = await book(event._id, 1)

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/sold out/i)
    })

    it('returns 400 when the event has already started', async () => {
        const event = await createEvent({ dateTime: daysAgo(1) })
        const res = await book(event._id, 1)
        expect(res.status).toBe(400)
    })

    it('returns 400 for zero or fractional tickets', async () => {
        const event = await createEvent()
        expect((await book(event._id, 0)).status).toBe(400)
        expect((await book(event._id, 1.5)).status).toBe(400)
    })
})