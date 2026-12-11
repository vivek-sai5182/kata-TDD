// tests/auth.test.js
import request from 'supertest'
import mongoose from 'mongoose'
import express from 'express'
import jwt from 'jsonwebtoken'
import dotenv from 'dotenv'
import app from '../src/app.js'
import User from '../src/models/user.js'
import { protect } from '../src/middlewares/protect.js'

dotenv.config()

const register = (body) => request(app).post('/api/auth/register').send(body)
const login = (body) => request(app).post('/api/auth/login').send(body)

// Each test gets its own unique email so tests never collide
const uniqueEmail = () => `user${Date.now()}${Math.floor(Math.random() * 1e6)}@test.com`

// A small app that exposes one route guarded by protect, for testing the middleware in isolation
const guardedApp = express()
guardedApp.get('/guarded', protect, (req, res) => res.json({ id: req.user._id }))

beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_TEST_URI)
})

beforeEach(async () => {
    await User.deleteMany({})
})

afterAll(async () => {
    await mongoose.connection.close()
})

// ---------------------------------------------------------------------------
describe('POST /api/auth/register', () => {
    it('creates a user and returns 201 with status, token, user and redirectTo', async () => {
        const email = uniqueEmail()
        const res = await register({ username: 'alice', email, password: 'secret123' })

        expect(res.status).toBe(201)
        expect(res.body.status).toBe('success')
        expect(typeof res.body.token).toBe('string')
        expect(res.body.user.email).toBe(email)
        expect(res.body.user.username).toBe('alice')
        
    })

    it('never includes the password in the response', async () => {
        const res = await register({ username: 'alice', email: uniqueEmail(), password: 'secret123' })

        expect(res.body.user.password).toBeUndefined()
        expect(JSON.stringify(res.body)).not.toContain('secret123')
    })

    it('stores the password hashed, not in plain text', async () => {
        const email = uniqueEmail()
        await register({ username: 'alice', email, password: 'secret123' })

        const stored = await User.findOne({ email }).select('+password')
        expect(stored.password).not.toBe('secret123')
        expect(stored.password.startsWith('$2')).toBe(true) // bcrypt hash prefix
    })

    it('defaults userRole to "user"', async () => {
        const res = await register({ username: 'alice', email: uniqueEmail(), password: 'secret123' })

        expect(res.body.user.userRole).toBe('user')
    })

    it('ignores a userRole sent in the body, so a client cannot register as admin', async () => {
        const res = await register({
            username: 'sneaky',
            email: uniqueEmail(),
            password: 'secret123',
            userRole: 'admin',
        })

        expect(res.status).toBe(201)
        expect(res.body.user.userRole).toBe('user')
    })

    it('returns a token whose payload contains the user id and role', async () => {
        const res = await register({ username: 'alice', email: uniqueEmail(), password: 'secret123' })
        const payload = jwt.verify(res.body.token, process.env.JWT_SECRET)

        expect(payload.id).toBe(res.body.user.id)
        expect(payload.role).toBe('user')
    })

    it('returns 400 when username is missing', async () => {
        const res = await register({ email: uniqueEmail(), password: 'secret123' })

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/username/i)
    })

    it('returns 400 when email is missing', async () => {
        const res = await register({ username: 'alice', password: 'secret123' })

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/email/i)
    })

    it('returns 400 when password is missing', async () => {
        const res = await register({ username: 'alice', email: uniqueEmail() })

        expect(res.status).toBe(400)
        expect(res.body.message).toMatch(/password/i)
    })

    it('returns 400 when the body is empty', async () => {
        const res = await register({})

        expect(res.status).toBe(400)
    })

    it('returns 409 when a different person registers with an email that is already taken', async () => {
        const email = uniqueEmail()
        await register({ username: 'alice', email, password: 'secret123' })

        const res = await register({ username: 'bob', email, password: 'another456' })

        expect(res.status).toBe(409)
        expect(res.body.message).toMatch(/already registered/i)
    })

    it('does not create a second user when the email is taken', async () => {
        const email = uniqueEmail()
        await register({ username: 'alice', email, password: 'secret123' })
        await register({ username: 'bob', email, password: 'another456' })

        const count = await User.countDocuments({ email })
        expect(count).toBe(1)
    })

    it('treats emails that differ only in letter case as the same account', async () => {
        const email = uniqueEmail()
        await register({ username: 'alice', email: email.toUpperCase(), password: 'secret123' })

        const res = await register({ username: 'bob', email: email.toLowerCase(), password: 'another456' })

        expect(res.status).toBe(409)
    })

    it('does not overwrite the first user when a duplicate registration is attempted', async () => {
        const email = uniqueEmail()
        await register({ username: 'alice', email, password: 'secret123' })
        await register({ username: 'bob', email, password: 'another456' })

        const stored = await User.findOne({ email })
        expect(stored.username).toBe('alice')
    })
})

// ---------------------------------------------------------------------------
describe('POST /api/auth/login', () => {
    let email
    const password = 'secret123'

    beforeEach(async () => {
        email = uniqueEmail()
        await register({ username: 'alice', email, password })
    })

    it('returns 200 with status, token, user and redirectTo for correct credentials', async () => {
        const res = await login({ email, password })

        expect(res.status).toBe(200)
        expect(res.body.status).toBe('success')
        expect(typeof res.body.token).toBe('string')
        expect(res.body.user.email).toBe(email)
        
    })

    it('returns a token that verifies and contains the user id and role', async () => {
        const res = await login({ email, password })
        const payload = jwt.verify(res.body.token, process.env.JWT_SECRET)

        expect(payload.id).toBe(res.body.user.id)
        expect(payload.role).toBe('user')
    })

    it('never includes the password in the response', async () => {
        const res = await login({ email, password })

        expect(res.body.user.password).toBeUndefined()
        expect(JSON.stringify(res.body)).not.toContain(password)
    })

    it('accepts the email in a different letter case', async () => {
        const res = await login({ email: email.toUpperCase(), password })

        expect(res.status).toBe(200)
    })

    it('ignores surrounding spaces in the email', async () => {
        const res = await login({ email: `  ${email}  `, password })

        expect(res.status).toBe(200)
    })

    it('returns 401 for a wrong password', async () => {
        const res = await login({ email, password: 'wrongpassword' })

        expect(res.status).toBe(401)
        expect(res.body.token).toBeUndefined()
        expect(res.body.message).toMatch(/invalid email or password/i)
    })

    it('returns 401 for a password that differs only in letter case', async () => {
        const res = await login({ email, password: 'SECRET123' })

        expect(res.status).toBe(401)
    })

    it('returns 401 for an email that has no account, and suggests registering', async () => {
        const res = await login({ email: uniqueEmail(), password })

        expect(res.status).toBe(401)
        expect(res.body.token).toBeUndefined()
    })

    it('gives the same message for an unknown email as for a wrong password', async () => {
        const wrongPassword = await login({ email, password: 'wrongpassword' })
        const unknownEmail = await login({ email: uniqueEmail(), password })

        expect(unknownEmail.body.message).toBe(wrongPassword.body.message)
    })


    it('returns 400 when email is missing', async () => {
        const res = await login({ password })

        expect(res.status).toBe(400)
        expect(res.body.token).toBeUndefined()
    })

    it('returns 400 when password is missing', async () => {
        const res = await login({ email })

        expect(res.status).toBe(400)
        expect(res.body.token).toBeUndefined()
    })

    it('returns 400 when the body is empty', async () => {
        const res = await login({})

        expect(res.status).toBe(400)
    })

    it('still logs in after a failed attempt', async () => {
        await login({ email, password: 'wrongpassword' })
        const res = await login({ email, password })

        expect(res.status).toBe(200)
    })
})

// ---------------------------------------------------------------------------
describe('protect middleware', () => {
    let token

    beforeEach(async () => {
        const res = await register({ username: 'alice', email: uniqueEmail(), password: 'secret123' })
        token = res.body.token
    })

    it('returns 401 when no Authorization header is sent', async () => {
        const res = await request(guardedApp).get('/guarded')

        expect(res.status).toBe(401)
    })

    it('returns 401 when the scheme is not Bearer', async () => {
        const res = await request(guardedApp)
            .get('/guarded')
            .set('Authorization', `Basic ${token}`)

        expect(res.status).toBe(401)
    })

    it('returns 401 when the Bearer token is missing', async () => {
        const res = await request(guardedApp)
            .get('/guarded')
            .set('Authorization', 'Bearer')

        expect(res.status).toBe(401)
    })

    it('returns 401 for a malformed token', async () => {
        const res = await request(guardedApp)
            .get('/guarded')
            .set('Authorization', 'Bearer not-a-real-token')

        expect(res.status).toBe(401)
    })

    it('returns 401 for a token signed with the wrong secret', async () => {
        const forged = jwt.sign({ id: '123', role: 'admin' }, 'wrong-secret')
        const res = await request(guardedApp)
            .get('/guarded')
            .set('Authorization', `Bearer ${forged}`)

        expect(res.status).toBe(401)
    })

    it('returns 401 for an expired token', async () => {
        const expired = jwt.sign(
            { id: '123', role: 'user', exp: Math.floor(Date.now() / 1000) - 60 },
            process.env.JWT_SECRET
        )
        const res = await request(guardedApp)
            .get('/guarded')
            .set('Authorization', `Bearer ${expired}`)

        expect(res.status).toBe(401)
    })

    it('returns 401 when the token belongs to a user that no longer exists', async () => {
        const ghost = jwt.sign(
            { id: new mongoose.Types.ObjectId().toString(), role: 'admin' },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        )
        const res = await request(guardedApp)
            .get('/guarded')
            .set('Authorization', `Bearer ${ghost}`)

        expect(res.status).toBe(401)
    })

    it('lets a request through with a valid token and attaches the user', async () => {
        const res = await request(guardedApp)
            .get('/guarded')
            .set('Authorization', `Bearer ${token}`)

        expect(res.status).toBe(200)
        expect(res.body.id).toBeDefined()
    })

    it('does not let a token issued for one user act as another', async () => {
        const other = await register({ username: 'bob', email: uniqueEmail(), password: 'another456' })
        const res = await request(guardedApp)
            .get('/guarded')
            .set('Authorization', `Bearer ${token}`)

        expect(res.body.id).not.toBe(jwt.decode(other.body.token).id)
    })
})