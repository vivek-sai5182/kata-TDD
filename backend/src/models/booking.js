import mongoose from 'mongoose'

const bookingSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'User is required'],
        index: true,
    },
    event: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Event',
        required: [true, 'Event is required'],
        index: true,
    },
    tickets: {
        type: Number,
        required: [true, 'Number of tickets is required'],
        min: [1, 'At least 1 ticket is required'],
        validate: {
            validator: Number.isInteger,
            message: 'Number of tickets must be a whole number',
        },
    },
    totalPrice: {
        type: Number,
        required: [true, 'Total price is required'],
        min: [0, 'Total price cannot be negative'],
    },
    bookedAt: {
        type: Date,
        default: Date.now,
    },
    status: {
        type: String,
        enum: ['confirmed', 'cancelled'],
        default: 'confirmed',
    },
})

const Booking = mongoose.model('Booking', bookingSchema)

export default Booking