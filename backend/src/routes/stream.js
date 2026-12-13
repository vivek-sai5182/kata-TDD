import { Router } from 'express'
import jwt from 'jsonwebtoken'
import Event from '../models/event.js'
import { addClient, removeClient } from '../utils/seatStream.js'

export const streamRouter = Router()

streamRouter.get('/:eventCode/stream', async (req, res) => {
    try {
        jwt.verify(req.query.token, process.env.JWT_SECRET)
    } catch {
        return res.status(401).end()
    }

    try {
        const eventCode = req.params.eventCode.trim().toUpperCase()
        const event = await Event.findOne({ eventCode }).lean()
        if (!event) return res.status(404).end()

        res.set({
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
        })
        res.flushHeaders()

        res.write(`event: seats\ndata: ${JSON.stringify({ seatsAvailable: event.seatsAvailable })}\n\n`)

        addClient(eventCode, res)

        const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000)

        req.on('close', () => {
            clearInterval(heartbeat)
            removeClient(eventCode, res)
        })
    } catch (err) {
        res.status(500).end()
    }
})