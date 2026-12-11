import jwt from 'jsonwebtoken'
import User from '../models/user.js'

const TOKEN_EXPIRY = '1d'

// generates a token for users when logging in or registering new account.
export const signToken = (user) =>
    jwt.sign(
        { id: user._id, role: user.userRole },
        process.env.JWT_SECRET,
        { expiresIn: TOKEN_EXPIRY }
    )

// Verifies the Bearer token on every api call to make sure its not fake.

export const protect = async (req, res, next) => {
    const [scheme, token] = (req.headers.authorization || '').split(' ')

    if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ message: 'Not authenticated. Please log in.' })
    }

    let payload
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET)
    } catch {
        // Covers forged, malformed, and expired tokens
        return res.status(401).json({ message: 'Session is invalid or has expired. Please log in again.' })
    }

    try {
        // Confirm the user still exists, so a deleted account's token stops working
        const user = await User.findById(payload.id)
        if (!user) {
            return res.status(401).json({ message: 'User for this session no longer exists.' })
        }

        req.user = user
        next()
    } catch {
        return res.status(500).json({ message: 'Authentication failed' })
    }
}

// Restricts a route to the given roles, so users cant access admin's.
export const restrictTo = (...roles) => (req, res, next) => {
    if (!req.user || !roles.includes(req.user.userRole)) {
        return res.status(403).json({ message: 'You do not have permission to perform this action' })
    }
    next()
}