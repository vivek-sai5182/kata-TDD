// tests/auth.test.js
import request from 'supertest'
import mongoose from 'mongoose'
import dotenv from 'dotenv'
import app from '../src/app.js'

dotenv.config()

const uniqueEmail = () => `user${Date.now()}${Math.floor(Math.random() * 1e6)}@test.com`

beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_TEST_URI)
})

beforeEach(async () => {
    // Clear users between tests so each test starts from a known state
    await mongoose.connection.db.collection('users').deleteMany({})
})

afterAll(async () => {
    await mongoose.connection.close()
})

describe('POST /api/auth/register', () => {
    it('registers a new user and returns 201 without exposing the password', async () => {
        const email = uniqueEmail()
        const res = await request(app)
            .post('/api/auth/register')
            .send({ name: 'Test User', email, password: 'secret123' })

        expect(res.status).toBe(201)
        expect(res.body.user.email).toBe(email)
        expect(res.body.user.password).toBeUndefined()
    })

    it('returns 400 when required fields are missing', async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({ email: uniqueEmail() })

        expect(res.status).toBe(400)
        expect(res.body.message).toBeDefined()
    })

    it('returns 409 when the email is already registered', async () => {
        const email = uniqueEmail()
        await request(app)
            .post('/api/auth/register')
            .send({ name: 'First', email, password: 'secret123' })

        const res = await request(app)
            .post('/api/auth/register')
            .send({ name: 'Second', email, password: 'another456' })

        expect(res.status).toBe(409)
        expect(res.body.message).toBeDefined()
    })
})

describe('POST /api/auth/login', () => {
    const email = uniqueEmail()
    const password = 'secret123'

    beforeEach(async () => {
        await request(app)
            .post('/api/auth/register')
            .send({ name: 'Login User', email, password })
    })

    it('returns 200 and a JWT for valid credentials', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email, password })

        expect(res.status).toBe(200)
        expect(typeof res.body.token).toBe('string')
        expect(res.body.token.split('.')).toHaveLength(3) // JWT has three parts
    })

    it('returns 401 for a wrong password', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email, password: 'wrongpassword' })

        expect(res.status).toBe(401)
        expect(res.body.token).toBeUndefined()
    })

    it('returns 401 for an unknown email with the same message as a wrong password', async () => {
        const wrongPassword = await request(app)
            .post('/api/auth/login')
            .send({ email, password: 'wrongpassword' })
        const unknownEmail = await request(app)
            .post('/api/auth/login')
            .send({ email: uniqueEmail(), password })

        expect(unknownEmail.status).toBe(401)
        expect(unknownEmail.body.message).toBe(wrongPassword.body.message)
    })

    it('returns 400 when email or password is missing', async () => {
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email })

        expect(res.status).toBe(400)
    })
})

describe('Protected routes', () => {
    it('returns 401 when no token is sent', async () => {
        const res = await request(app).get('/api/bookings/me')

        expect(res.status).toBe(401)
    })

    it('returns 401 when the token is invalid', async () => {
        const res = await request(app)
            .get('/api/bookings/me')
            .set('Authorization', 'Bearer not-a-real-token')

        expect(res.status).toBe(401)
    })
})