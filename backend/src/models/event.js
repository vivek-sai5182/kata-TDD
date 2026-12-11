import mongoose from 'mongoose'
import { generateEventCode } from '../utils/generateEventCode.js'

const eventSchema = new mongoose.Schema(
    {
        // The unique ID is MongoDB's _id, so it isn't declared here

        eventCode: {
            type: String,
            unique: true,
            immutable: true,
            trim: true,
            uppercase: true,
        },
        name: {
            type: String,
            required: [true, 'Event name is required'],
            trim: true,
        },
        venue: {
            type: String,
            required: [true, 'Venue is required'],
            trim: true,
        },
        category: {
            type: String,
            required: [true, 'Category is required'],
            lowercase: true,
            trim: true,
        },
        dateTime: {
            type: Date,
            required: [true, 'Date and time are required'],
        },
        ticketPrice: {
            type: Number,
            required: [true, 'Ticket price is required'],
            min: [0, 'Ticket price cannot be negative'],
        },
        seatsAvailable: {
            type: Number,
            required: [true, 'Number of seats is required'],
            min: [0, 'Seats available cannot be negative'],
            validate: {
                validator: Number.isInteger,
                message: 'Seats available must be a whole number',
            },
        },
    }
)

eventSchema.pre('validate', function () {
    if (this.isNew && !this.eventCode) {
        this.eventCode = generateEventCode()
    }
})

const Event = mongoose.model('Event', eventSchema)

export default Event