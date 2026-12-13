import http from 'http'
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

let server
let baseUrl
let adminToken
let user1Token
let user2Token

beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_TEST_URI)
    server = app.listen(0)
    baseUrl = `http://127.0.0.1:${server.address().port}`
})

beforeEach(async () => {
    await Promise.all([Event.deleteMany({}), Booking.deleteMany({}), User.deleteMany({})])

    const admin = await User.create({ username: 'admin', email: 'admin@test.com', password: 'secret123', userRole: 'admin' })
    const user1 = await User.create({ username: 'user1', email: 'user1@test.com', password: 'secret123' })
    const user2 = await User.create({ username: 'user2', email: 'user2@test.com', password: 'secret123' })

    adminToken = signToken(admin)
    user1Token = signToken(user1)
    user2Token = signToken(user2)
})

afterAll(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await mongoose.connection.close()
})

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

// Opens the SSE stream the way a browser does and collects the messages it receives
const openStream = (eventCode, token) =>
    new Promise((resolve, reject) => {
        const req = http.get(
            `${baseUrl}${API}/${eventCode}/stream?token=${encodeURIComponent(token)}`,
            (res) => {
                if (res.statusCode !== 200) {
                    res.resume()
                    return reject(new Error(`Stream returned ${res.statusCode}`))
                }

                const messages = []
                let buffer = ''
                res.setEncoding('utf8')
                res.on('data', (chunk) => {
                    buffer += chunk
                    let end
                    while ((end = buffer.indexOf('\n\n')) !== -1) {
                        const lines = buffer.slice(0, end).split('\n')
                        buffer = buffer.slice(end + 2)
                        const eventLine = lines.find((l) => l.startsWith('event: '))
                        const dataLine = lines.find((l) => l.startsWith('data: '))
                        if (eventLine && dataLine) {
                            messages.push({ event: eventLine.slice(7), data: JSON.parse(dataLine.slice(6)) })
                        }
                    }
                })

                resolve({ messages, close: () => req.destroy() })
            }
        )
        req.on('error', reject)
    })

// Waits until a matching message arrives, or fails after the timeout
const waitForMessage = async (stream, predicate, timeout = 3000) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
        const found = stream.messages.find(predicate)
        if (found) return found
        await new Promise((r) => setTimeout(r, 25))
    }
    throw new Error('Expected SSE message did not arrive')
}

const waitForSeats = (stream, seatsAvailable) =>
    waitForMessage(stream, (m) => m.event === 'seats' && m.data.seatsAvailable === seatsAvailable)

describe('seat count stream', () => {
    let openStreams = []

    const connect = async (eventCode, token) => {
        const stream = await openStream(eventCode, token)
        openStreams.push(stream)
        return stream
    }

    afterEach(() => {
        openStreams.forEach((s) => s.close())
        openStreams = []
    })

    it('rejects a stream without a valid token', async () => {
        const event = await createEvent()
        await expect(openStream(event.eventCode, 'bad-token')).rejects.toThrow('401')
    })

    it('returns 404 for an event code that does not exist', async () => {
        await expect(openStream('ZZ99999', user2Token)).rejects.toThrow('404')
    })

    it('sends the current seat count as soon as a user connects', async () => {
        const event = await createEvent({ seatsAvailable: 10 })
        const user2Stream = await connect(event.eventCode, user2Token)

        const msg = await waitForSeats(user2Stream, 10)
        expect(msg.data.seatsAvailable).toBe(10)
    })

    it('pushes the new count to user2 when user1 books tickets', async () => {
        const event = await createEvent({ seatsAvailable: 10 })
        const user2Stream = await connect(event.eventCode, user2Token)
        await waitForSeats(user2Stream, 10)

        const res = await request(app)
            .post(`${API}/${event._id}/book`)
            .set('Authorization', `Bearer ${user1Token}`)
            .send({ tickets: 3 })
        expect(res.status).toBe(201)

        await waitForSeats(user2Stream, 7)
    })

    it('pushes the restored count to user2 when user1 cancels', async () => {
        const event = await createEvent({ seatsAvailable: 10 })
        const user2Stream = await connect(event.eventCode, user2Token)
        await waitForSeats(user2Stream, 10)

        const booked = await request(app)
            .post(`${API}/${event._id}/book`)
            .set('Authorization', `Bearer ${user1Token}`)
            .send({ tickets: 3 })
        await waitForSeats(user2Stream, 7)

        const cancelled = await request(app)
            .post(`/api/bookings/${booked.body.booking._id}/cancel`)
            .set('Authorization', `Bearer ${user1Token}`)
            .send({ tickets: 3 })
        expect(cancelled.status).toBe(200)

        await waitForSeats(user2Stream, 10)
    })

    it('pushes the new count when an admin adds seats', async () => {
        const event = await createEvent({ seatsAvailable: 10 })
        const user2Stream = await connect(event.eventCode, user2Token)
        await waitForSeats(user2Stream, 10)

        await request(app)
            .post(`${API}/${event._id}/add-seats`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ seats: 5, eventCode: event.eventCode })

        await waitForSeats(user2Stream, 15)
    })

    it('tells viewers when the admin deletes the event', async () => {
        const event = await createEvent()
        const user2Stream = await connect(event.eventCode, user2Token)

        await request(app)
            .delete(`${API}/${event._id}`)
            .query({ eventCode: event.eventCode })
            .set('Authorization', `Bearer ${adminToken}`)

        await waitForMessage(user2Stream, (m) => m.event === 'deleted')
    })

    it('sends nothing new when a booking is rejected', async () => {
        const event = await createEvent({ seatsAvailable: 2 })
        const user2Stream = await connect(event.eventCode, user2Token)
        await waitForSeats(user2Stream, 2)

        const res = await request(app)
            .post(`${API}/${event._id}/book`)
            .set('Authorization', `Bearer ${user1Token}`)
            .send({ tickets: 5 })
        expect(res.status).toBe(400)

        await new Promise((r) => setTimeout(r, 300))
        expect(user2Stream.messages.filter((m) => m.event === 'seats')).toHaveLength(1)
    })

    it('only sends updates for the event being watched', async () => {
        const watched = await createEvent({ name: 'Watched', seatsAvailable: 10 })
        const other = await createEvent({ name: 'Other', seatsAvailable: 10 })
        const user2Stream = await connect(watched.eventCode, user2Token)
        await waitForSeats(user2Stream, 10)

        await request(app)
            .post(`${API}/${other._id}/book`)
            .set('Authorization', `Bearer ${user1Token}`)
            .send({ tickets: 4 })

        await new Promise((r) => setTimeout(r, 300))
        expect(user2Stream.messages.filter((m) => m.event === 'seats')).toHaveLength(1)
    })
})