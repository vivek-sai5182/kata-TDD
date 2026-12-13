import { Router } from 'express'
import User from '../models/user.js'
import { signToken,protect } from '../utils/protect.js'

export const authRouter = Router()

// Only expose safe fields. The password is never included in a response.
const toPublicUser = (user) => ({
    id: user._id,
    username: user.username,
    email: user.email,
    userRole: user.userRole,
})


authRouter.post('/register', async (req, res) => {
    try {
        const { username, email, password } = req.body

        const user = await User.create({ username, email, password })

        return res.status(201).json({
            status: 'success',
            token: signToken(user),
            user: toPublicUser(user),
        })
    } catch (err) {
        
        if (err.code === 11000) {
            return res.status(409).json({ message: 'Email is already registered' })
        }
        // Missing or invalid fields from the schema
        if (err.name === 'ValidationError') {
            const message = Object.values(err.errors).map((e) => e.message).join(', ')
            return res.status(400).json({ message })
        }
        return res.status(500).json({ message: 'Registration failed' })
    }
})


authRouter.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body

        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password are required' })
        }

        const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password')

        if (!user) {
            return res.status(401).json({
                status: 'fail',
                message: 'Invalid email or password',
            })
        }

        const passwordMatches = await user.comparePassword(password)
        if (!passwordMatches) {
            return res.status(401).json({
                status: 'fail',
                message: 'Invalid email or password',
            })
        }

        return res.status(200).json({
            status: 'success',
            token: signToken(user),
            user: toPublicUser(user),
        })
    } catch (err) {
        return res.status(500).json({ message: 'Login failed' })
    }
})
// to get the details of logged in user.
authRouter.get('/me', protect, (req, res) => {
    return res.status(200).json({
        status: 'success',
        user: toPublicUser(req.user),
    })
})