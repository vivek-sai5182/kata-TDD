import { Router } from 'express'
import mongoose from 'mongoose'
import Event from '../models/event.js'
import Booking from '../models/booking.js'
import { broadcast, broadcastSeats } from '../utils/seatStream.js'
export const bookingsRouter = Router()

// Returns the logged-in user's bookings, latest first
bookingsRouter.get('/me', async (req, res) => {
    try {
        const bookings = await Booking.find({ user: req.user._id })
            .sort({ bookedAt: -1, _id: -1 }) // latest first, _id breaks ties
            .populate('event', 'name venue category dateTime ticketPrice eventCode')
            .lean()

        return res.status(200).json({
            status: 'success',
            total: bookings.length,
            bookings,
        })
    } catch (err) {
        return res.status(500).json({ message: 'Failed to fetch bookings' })
    }
})

//cancelling tickets after booking, partial and full cancellation is possible. 
bookingsRouter.post('/:id/cancel', async (req, res) => {
    try {
        const { id } = req.params
        const { tickets } = req.body

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({ message: 'Invalid booking id' })
        }
        if (!Number.isInteger(tickets) || tickets < 1) {
            return res.status(400).json({ message: 'Tickets must be a whole number of at least 1' })
        }

        const booking = await Booking.findById(id)

        // 404 for someone else's booking too, so the route doesn't reveal which ids exist
        if (!booking || booking.user.toString() !== req.user._id.toString()) {
            return res.status(404).json({ message: 'Booking not found' })
        }
        if (booking.status === 'cancelled') {
            return res.status(400).json({ message: 'This booking is already cancelled' })
        }
        if (tickets > booking.tickets) {
            return res.status(400).json({
                message: `This booking has ${booking.tickets} ticket(s), so you cannot cancel ${tickets}`,
            })
        }

        const event = await Event.findById(booking.event).lean()
        if (!event) {
            return res.status(404).json({ message: 'Event not found' })
        }
        if (event.dateTime <= new Date()) {
            return res.status(400).json({ message: 'This event has already started, so bookings cannot be cancelled' })
        }

        const left = booking.tickets - tickets
        const pricePerTicket = booking.totalPrice / booking.tickets
        const change = left === 0
            ? { status: 'cancelled' }
            : { tickets: left, totalPrice: Math.round(pricePerTicket * left * 100) / 100 }

        // Applies only if the booking still has the ticket count we just read.
        // Two simultaneous cancels cannot both take the same tickets.
        const updated = await Booking.findOneAndUpdate(
            { _id: booking._id, status: 'confirmed', tickets: booking.tickets },
            { $set: change },
            { new: true }
        )
        if (!updated) {
            return res.status(409).json({ message: 'Your booking was changed by another request. Please try again.' })
        }

        try {
            await Event.updateOne({ _id: booking.event }, { $inc: { seatsAvailable: tickets } })
        } catch (err) {
            // The seats could not be returned, so put the booking back the way it was
            await Booking.updateOne(
                { _id: booking._id },
                { $set: { tickets: booking.tickets, totalPrice: booking.totalPrice, status: booking.status } }
            )
            throw err
        }

        const after = await Event.findById(booking.event).lean()
        broadcastSeats(after.eventCode, after.seatsAvailable)

        return res.status(200).json({
            status: 'success',
            message: `${tickets} ticket(s) cancelled`,
            booking: updated,
            seatsAvailable: after.seatsAvailable,
        })
    }  catch (err) {
        console.error('CANCEL ERROR:', err)
        return res.status(500).json({ message: 'Cancellation failed' })
    }
})