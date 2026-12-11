// tests/events.test.js
import request from 'supertest'
import mongoose from 'mongoose'
import dotenv from 'dotenv'
import app from '../src/app.js'
import User from '../src/models/user.js'
import Event from '../src/models/event.js'
import { signToken } from '../src/utils/protect.js'

dotenv.config({ quiet: true })

const API = '/api/events'
const DAY = 24 * 60 * 60 * 1000

// Dates relative to now
const futureDate = (days = 1) => new Date(Date.now() + days * DAY)
const pastDate = (days = 1) => new Date(Date.now() - days * DAY)

// Creates a user with the given role and returns a token for it
const makeAuth = async (userRole = 'user') => {
    const email = `u${Date.now()}${Math.floor(Math.random() * 1e6)}@test.com`
    const user = await User.create({ username: 'tester', email, password: 'secret123', userRole })
    return { user, token: signToken(user) }
}

// Creates an event directly in the database (bypasses the route's checks)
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

// A valid body for POST and PUT
const validEvent = (overrides = {}) => ({
    name: 'Tech Summit',
    venue: 'Convention Hall',
    category: 'conference',
    dateTime: futureDate(7).toISOString(),
    ticketPrice: 1200,
    seatsAvailable: 300,
    ...overrides,
})

let admin
let adminToken
let user
let userToken

beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_TEST_URI)
})

beforeEach(async () => {
    await Event.deleteMany({})
    await User.deleteMany({})
    ;({ user: admin, token: adminToken } = await makeAuth('admin'))
    ;({ user, token: userToken } = await makeAuth('user'))
})

afterAll(async () => {
    await mongoose.connection.close()
})

// ===========================================================================
describe('POST /api/events', () => {
    it('returns 401 when no token is sent', async () => {
        const res = await request(app).post(API).send(validEvent())

        expect(res.status).toBe(401)
        expect(await Event.countDocuments()).toBe(0)
    })

    it('returns 401 for a forged token', async () => {
        const forged = signToken({ _id: admin._id, userRole: 'admin' }).slice(0, -2) + 'xx'
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${forged}`)
            .send(validEvent())

        expect(res.status).toBe(401)
    })

    it('returns 403 for a logged-in user who is not an admin', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${userToken}`)
            .send(validEvent())

        expect(res.status).toBe(403)
        expect(await Event.countDocuments()).toBe(0)
    })

    it('creates an event for an admin and returns 201 with the saved event', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent())

        expect(res.status).toBe(201)
        expect(res.body.status).toBe('success')
        expect(res.body.event.name).toBe('Tech Summit')
        expect(res.body.event.venue).toBe('Convention Hall')
        expect(res.body.event.category).toBe('conference')
        expect(res.body.event.ticketPrice).toBe(1200)
        expect(res.body.event.seatsAvailable).toBe(300)
        expect(res.body.event._id).toBeDefined()
        expect(await Event.countDocuments()).toBe(1)
    })

    it('generates an event code in the format of 2 letters and 5 digits', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent())

        expect(res.body.event.eventCode).toMatch(/^[A-Z0-9]{7}$/)
        expect(res.body.event.eventCode.replace(/[^A-Z]/g, '')).toHaveLength(2)
        expect(res.body.event.eventCode.replace(/[^0-9]/g, '')).toHaveLength(5)
    })

    it('ignores an eventCode sent by the client and generates its own', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ eventCode: 'ZZ00000' }))

        expect(res.status).toBe(201)
        expect(res.body.event.eventCode).not.toBe('ZZ00000')
    })

    it('ignores an _id sent by the client', async () => {
        const fakeId = new mongoose.Types.ObjectId().toString()
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ _id: fakeId }))

        expect(res.status).toBe(201)
        expect(res.body.event._id).not.toBe(fakeId)
    })

    it('accepts a category outside the old enum list', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ category: 'Poetry Slam' }))

        expect(res.status).toBe(201)
        expect(res.body.event.category).toBe('poetry slam') // lowercased on save
    })

    it('returns 400 when name is missing', async () => {
        const body = validEvent()
        delete body.name
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(body)

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/name/i)
        expect(await Event.countDocuments()).toBe(0)
    })

    it('returns 400 when venue is missing', async () => {
        const body = validEvent()
        delete body.venue
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(body)

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/venue/i)
    })

    it('returns 400 when category is missing', async () => {
        const body = validEvent()
        delete body.category
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(body)

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/category/i)
    })

    it('returns 400 when dateTime is missing', async () => {
        const body = validEvent()
        delete body.dateTime
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(body)

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/date/i)
    })

    it('returns 400 when ticketPrice is missing', async () => {
        const body = validEvent()
        delete body.ticketPrice
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(body)

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/ticket price/i)
    })

    it('returns 400 when seatsAvailable is missing', async () => {
        const body = validEvent()
        delete body.seatsAvailable
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(body)

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/seats/i)
    })

    it('returns 400 for a negative ticket price', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ ticketPrice: -10 }))

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/negative/i)
    })

    it('accepts a ticket price of zero for free events', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ ticketPrice: 0 }))

        expect(res.status).toBe(201)
    })

    it('returns 400 for a negative number of seats', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ seatsAvailable: -1 }))

        expect(res.status).toBe(400)
    })

    it('returns 400 for a fractional number of seats', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ seatsAvailable: 2.5 }))

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/whole number/i)
    })

    it('returns 400 when dateTime is in the past', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ dateTime: pastDate().toISOString() }))

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/future/i)
        expect(await Event.countDocuments()).toBe(0)
    })

    it('returns 400 when dateTime is not a valid date', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent({ dateTime: 'not-a-date' }))

        expect(res.status).toBe(400)
    })

    it('stores dateTime as a Date object', async () => {
        const res = await request(app)
            .post(API)
            .set('Authorization', `Bearer ${adminToken}`)
            .send(validEvent())

        const stored = await Event.findById(res.body.event._id)
        expect(stored.dateTime).toBeInstanceOf(Date)
    })

    it('gives two events with the same details different ids and codes', async () => {
        const a = await request(app).post(API).set('Authorization', `Bearer ${adminToken}`).send(validEvent())
        const b = await request(app).post(API).set('Authorization', `Bearer ${adminToken}`).send(validEvent())

        expect(a.body.event._id).not.toBe(b.body.event._id)
        expect(a.body.event.eventCode).not.toBe(b.body.event.eventCode)
    })
})

// ===========================================================================
describe('GET /api/events', () => {
    it('returns 401 when no token is sent', async () => {
        const res = await request(app).get(API)

        expect(res.status).toBe(401)
    })

    it('lets a logged-in user (not only admins) read the list', async () => {
        await makeEvent()
        const res = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)

        expect(res.status).toBe(200)
        expect(res.body.events).toHaveLength(1)
    })

    it('returns an empty list with total 0 when there are no events', async () => {
        const res = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)

        expect(res.status).toBe(200)
        expect(res.body.events).toEqual([])
        expect(res.body.total).toBe(0)
        expect(res.body.totalPages).toBe(0)
    })

    it('hides events whose dateTime has already passed', async () => {
        await makeEvent({ name: 'Old Show', dateTime: pastDate(2) })
        await makeEvent({ name: 'Upcoming Show', dateTime: futureDate(2) })

        const res = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)

        expect(res.body.events.map((e) => e.name)).toEqual(['Upcoming Show'])
        expect(res.body.total).toBe(1)
    })

    it('returns events sorted by dateTime, soonest first', async () => {
        await makeEvent({ name: 'Third', dateTime: futureDate(3) })
        await makeEvent({ name: 'First', dateTime: futureDate(1) })
        await makeEvent({ name: 'Second', dateTime: futureDate(2) })

        const res = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)

        expect(res.body.events.map((e) => e.name)).toEqual(['First', 'Second', 'Third'])
    })

    it('keeps a stable order for events with the same dateTime using _id', async () => {
        const sameTime = futureDate(5)
        for (let i = 0; i < 3; i++) {
            await makeEvent({ name: `Tie ${i}`, dateTime: sameTime })
        }

        const res = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)
        const ids = res.body.events.map((e) => e._id)
        const sortedIds = [...ids].sort()

        expect(ids).toEqual(sortedIds)
    })

    it('returns no duplicates or gaps across pages when dateTime is tied', async () => {
        const sameTime = futureDate(5)
        for (let i = 0; i < 5; i++) {
            await makeEvent({ name: `Tie ${i}`, dateTime: sameTime })
        }

        const seen = []
        for (const page of [1, 2, 3]) {
            const res = await request(app)
                .get(API)
                .query({ page, limit: 2 })
                .set('Authorization', `Bearer ${userToken}`)
            seen.push(...res.body.events.map((e) => e._id))
        }

        expect(seen).toHaveLength(5)
        expect(new Set(seen).size).toBe(5)
    })

    it('defaults to 20 events per page', async () => {
        for (let i = 0; i < 22; i++) {
            await makeEvent({ name: `Show ${i}`, dateTime: futureDate(i + 1) })
        }

        const res = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)

        expect(res.body.limit).toBe(20)
        expect(res.body.events).toHaveLength(20)
        expect(res.body.total).toBe(22)
        expect(res.body.totalPages).toBe(2)
    })

    it('caps limit at 25 when a larger value is requested', async () => {
        for (let i = 0; i < 26; i++) {
            await makeEvent({ name: `Show ${i}`, dateTime: futureDate(i + 1) })
        }

        const res = await request(app)
            .get(API)
            .query({ limit: 100 })
            .set('Authorization', `Bearer ${userToken}`)

        expect(res.body.limit).toBe(25)
        expect(res.body.events).toHaveLength(25)
    })

    it('accepts a limit smaller than the default', async () => {
        for (let i = 0; i < 5; i++) {
            await makeEvent({ dateTime: futureDate(i + 1) })
        }

        const res = await request(app)
            .get(API)
            .query({ limit: 2 })
            .set('Authorization', `Bearer ${userToken}`)

        expect(res.body.limit).toBe(2)
        expect(res.body.events).toHaveLength(2)
        expect(res.body.totalPages).toBe(3)
    })

    it('returns the second page when page=2 is requested', async () => {
        for (let i = 0; i < 5; i++) {
            await makeEvent({ name: `Show ${i}`, dateTime: futureDate(i + 1) })
        }

        const res = await request(app)
            .get(API)
            .query({ page: 2, limit: 2 })
            .set('Authorization', `Bearer ${userToken}`)

        expect(res.body.page).toBe(2)
        expect(res.body.events.map((e) => e.name)).toEqual(['Show 2', 'Show 3'])
    })

    it('returns an empty events array for a page past the last one', async () => {
        await makeEvent()

        const res = await request(app)
            .get(API)
            .query({ page: 9, limit: 5 })
            .set('Authorization', `Bearer ${userToken}`)

        expect(res.status).toBe(200)
        expect(res.body.events).toEqual([])
        expect(res.body.total).toBe(1)
    })

    it('falls back to page 1 when page is not a number', async () => {
        await makeEvent()

        const res = await request(app)
            .get(API)
            .query({ page: 'abc' })
            .set('Authorization', `Bearer ${userToken}`)

        expect(res.status).toBe(200)
        expect(res.body.page).toBe(1)
    })

    it('falls back to page 1 when page is zero or negative', async () => {
        await makeEvent()

        const zero = await request(app).get(API).query({ page: 0 }).set('Authorization', `Bearer ${userToken}`)
        const negative = await request(app).get(API).query({ page: -4 }).set('Authorization', `Bearer ${userToken}`)

        expect(zero.body.page).toBe(1)
        expect(negative.body.page).toBe(1)
    })

    it('falls back to the default limit when limit is zero or not a number', async () => {
        await makeEvent()

        const zero = await request(app).get(API).query({ limit: 0 }).set('Authorization', `Bearer ${userToken}`)
        const text = await request(app).get(API).query({ limit: 'many' }).set('Authorization', `Bearer ${userToken}`)

        expect(zero.body.limit).toBe(20)
        expect(text.body.limit).toBe(20)
    })

    it('includes sold-out events so the frontend can disable their Book button', async () => {
        await makeEvent({ name: 'Sold Out', seatsAvailable: 0 })

        const res = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)

        expect(res.body.events).toHaveLength(1)
        expect(res.body.events[0].seatsAvailable).toBe(0)
    })

    it('shows the same list to an admin as to a user', async () => {
        await makeEvent({ name: 'Shared' })

        const asUser = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)
        const asAdmin = await request(app).get(API).set('Authorization', `Bearer ${adminToken}`)

        expect(asAdmin.body.events.map((e) => e._id)).toEqual(asUser.body.events.map((e) => e._id))
    })
})

// ===========================================================================
describe('PUT /api/events/:id', () => {
    let event

    beforeEach(async () => {
        event = await makeEvent({ name: 'Original', venue: 'Old Venue', ticketPrice: 500, seatsAvailable: 100 })
    })

    it('returns 401 when no token is sent', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .send({ eventCode: event.eventCode, name: 'Hacked' })

        expect(res.status).toBe(401)
    })

    it('returns 403 for a logged-in user who is not an admin', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${userToken}`)
            .send({ eventCode: event.eventCode, name: 'Hacked' })

        expect(res.status).toBe(403)
        const unchanged = await Event.findById(event._id)
        expect(unchanged.name).toBe('Original')
    })

    it('returns 404 for an id that does not exist', async () => {
        const res = await request(app)
            .put(`${API}/${new mongoose.Types.ObjectId()}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, name: 'Ghost' })

        expect(res.status).toBe(404)
    })

    it('returns 400 for an id that is not a valid ObjectId', async () => {
        const res = await request(app)
            .put(`${API}/not-an-id`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, name: 'Bad' })

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/invalid event id/i)
    })

    it('returns 400 when the event code is missing', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ name: 'No Code' })

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/code is required/i)
    })

    it('returns 400 when the event code does not match this event', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: 'ZZ99999', name: 'Wrong Code' })

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/does not match/i)
        const unchanged = await Event.findById(event._id)
        expect(unchanged.name).toBe('Original')
    })

    it('returns 400 when the code belongs to a different event', async () => {
        const other = await makeEvent({ name: 'Other' })

        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: other.eventCode, name: 'Mixed Up' })

        expect(res.status).toBe(400)
        const unchanged = await Event.findById(event._id)
        expect(unchanged.name).toBe('Original')
    })

    it('accepts the event code in lowercase', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode.toLowerCase(), name: 'Lower Case' })

        expect(res.status).toBe(200)
        expect(res.body.event.name).toBe('Lower Case')
    })

    it('updates the sent fields and returns 200 with the updated event', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({
                eventCode: event.eventCode,
                name: 'Renamed',
                venue: 'New Venue',
                category: 'theatre',
                ticketPrice: 750,
            })

        expect(res.status).toBe(200)
        expect(res.body.event.name).toBe('Renamed')
        expect(res.body.event.venue).toBe('New Venue')
        expect(res.body.event.category).toBe('theatre')
        expect(res.body.event.ticketPrice).toBe(750)
    })

    it('leaves fields that were not sent unchanged', async () => {
        await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, name: 'Only Name' })

        const updated = await Event.findById(event._id)
        expect(updated.name).toBe('Only Name')
        expect(updated.venue).toBe('Old Venue')
        expect(updated.ticketPrice).toBe(500)
    })

    it('never changes eventCode, even when a new one is sent', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, eventCodeNew: 'ZZ00001', name: 'Kept Code' })

        expect(res.body.event.eventCode).toBe(event.eventCode)
    })

    it('never changes seatsAvailable, even when it is sent', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, seatsAvailable: 5000 })

        expect(res.status).toBe(200)
        expect(res.body.event.seatsAvailable).toBe(100)
    })

    it('never changes the _id, even when it is sent', async () => {
        const fakeId = new mongoose.Types.ObjectId().toString()
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, _id: fakeId, name: 'Id Check' })

        expect(res.body.event._id).toBe(event._id.toString())
    })

    it('updates the dateTime to a future date', async () => {
        const newDate = futureDate(10).toISOString()
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, dateTime: newDate })

        expect(res.status).toBe(200)
        expect(new Date(res.body.event.dateTime).toISOString()).toBe(newDate)
    })

    it('returns 400 when the new dateTime is in the past', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, dateTime: pastDate().toISOString() })

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/future/i)
    })

    it('returns 400 when the new dateTime is not a valid date', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, dateTime: 'tomorrow-ish' })

        expect(res.status).toBe(400)
    })

    it('returns 400 for a negative ticket price and leaves the event unchanged', async () => {
        const res = await request(app)
            .put(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: event.eventCode, ticketPrice: -1 })

        expect(res.status).toBe(400)
        const unchanged = await Event.findById(event._id)
        expect(unchanged.ticketPrice).toBe(500)
    })

    it('returns 400 when the event has already started', async () => {
        const expired = await makeEvent({ name: 'Finished', dateTime: pastDate(1) })

        const res = await request(app)
            .put(`${API}/${expired._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ eventCode: expired.eventCode, name: 'Too Late' })

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/already started/i)
        const unchanged = await Event.findById(expired._id)
        expect(unchanged.name).toBe('Finished')
    })
})

// ===========================================================================
describe('DELETE /api/events/:id', () => {
    let event

    beforeEach(async () => {
        event = await makeEvent({ name: 'To Delete' })
    })

    it('returns 401 when no token is sent', async () => {
        const res = await request(app)
            .delete(`${API}/${event._id}`)
            .query({ eventCode: event.eventCode })

        expect(res.status).toBe(401)
        expect(await Event.findById(event._id)).not.toBeNull()
    })

    it('returns 403 for a logged-in user who is not an admin', async () => {
        const res = await request(app)
            .delete(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${userToken}`)
            .query({ eventCode: event.eventCode })

        expect(res.status).toBe(403)
        expect(await Event.findById(event._id)).not.toBeNull()
    })

    it('returns 404 for an id that does not exist', async () => {
        const res = await request(app)
            .delete(`${API}/${new mongoose.Types.ObjectId()}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .query({ eventCode: event.eventCode })

        expect(res.status).toBe(404)
    })

    it('returns 400 for an id that is not a valid ObjectId', async () => {
        const res = await request(app)
            .delete(`${API}/not-an-id`)
            .set('Authorization', `Bearer ${adminToken}`)
            .query({ eventCode: event.eventCode })

        expect(res.status).toBe(400)
    })

    it('returns 400 when the eventCode query is missing', async () => {
        const res = await request(app)
            .delete(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)

        expect(res.status).toBe(400)
        expect(await Event.findById(event._id)).not.toBeNull()
    })

    it('returns 400 when the event code does not match', async () => {
        const res = await request(app)
            .delete(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .query({ eventCode: 'ZZ99999' })

        expect(res.status).toBe(400)
        expect(await Event.findById(event._id)).not.toBeNull()
    })

    it('deletes the event and returns 200 when the admin sends the correct code', async () => {
        const res = await request(app)
            .delete(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .query({ eventCode: event.eventCode })

        expect(res.status).toBe(200)
        expect(res.body.message).toBe('Event deleted')
        expect(await Event.findById(event._id)).toBeNull()
    })

    it('makes the event disappear from the list after deletion', async () => {
        await request(app)
            .delete(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .query({ eventCode: event.eventCode })

        const list = await request(app).get(API).set('Authorization', `Bearer ${userToken}`)
        expect(list.body.events.map((e) => e._id)).not.toContain(event._id.toString())
    })

    it('returns 404 when deleting the same event a second time', async () => {
        const url = `${API}/${event._id}`
        await request(app).delete(url).set('Authorization', `Bearer ${adminToken}`).query({ eventCode: event.eventCode })
        const again = await request(app)
            .delete(url)
            .set('Authorization', `Bearer ${adminToken}`)
            .query({ eventCode: event.eventCode })

        expect(again.status).toBe(404)
    })

    it('lets an admin delete an event that has already started', async () => {
        const expired = await makeEvent({ name: 'Old', dateTime: pastDate(3) })

        const res = await request(app)
            .delete(`${API}/${expired._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .query({ eventCode: expired.eventCode })

        expect(res.status).toBe(200)
        expect(await Event.findById(expired._id)).toBeNull()
    })

    it('does not delete other events', async () => {
        const other = await makeEvent({ name: 'Keep Me' })

        await request(app)
            .delete(`${API}/${event._id}`)
            .set('Authorization', `Bearer ${adminToken}`)
            .query({ eventCode: event.eventCode })

        expect(await Event.findById(other._id)).not.toBeNull()
    })
})