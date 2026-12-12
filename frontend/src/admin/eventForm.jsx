import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import '../styles/adminEventPage.css'
import '../styles/adminEditPage.css'

const API_BASE = 'http://localhost:5000/api'

const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('token')}`,
})

const toIstInput = (value) =>
    new Date(value)
        .toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' })
        .slice(0, 16)
        .replace(' ', 'T')

const emptyForm = {
    name: '',
    venue: '',
    category: '',
    dateTime: '',
    ticketPrice: '',
    seatsAvailable: '',
}

const buildForm = (event) => ({
    name: event.name,
    venue: event.venue,
    category: event.category,
    dateTime: toIstInput(event.dateTime),
    ticketPrice: String(event.ticketPrice),
    seatsAvailable: '',
})

export default function EventForm({ event, isNew = false }) {
    const navigate = useNavigate()

    const [form, setForm] = useState(() => (isNew ? emptyForm : buildForm(event)))
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    const isCompleted = !isNew && new Date(event.dateTime) <= new Date()

    const update = (key) => (e) => setForm({ ...form, [key]: e.target.value })

    const goBack = () => {
        if (isNew) {
            navigate('/admin')
        } else {
            navigate(`/admin/events/${event.eventCode}`)
        }
    }

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError('')

        const name = form.name.trim()
        const venue = form.venue.trim()
        const category = form.category.trim()
        const price = Number(form.ticketPrice)
        const seats = Number(form.seatsAvailable)

        const start = new Date(`${form.dateTime}:00+05:30`)

        if (!name || !venue || !category) {
            setError('Name, venue and category are required.')
            return
        }
        if (Number.isNaN(start.getTime())) {
            setError('Enter a valid date and time.')
            return
        }
        if (!Number.isFinite(price) || price < 0) {
            setError('Ticket price must be 0 or more.')
            return
        }
        if (isNew && (!Number.isInteger(seats) || seats < 1)) {
            setError('Seats must be a whole number of at least 1.')
            return
        }

        const fields = {
            name,
            venue,
            category,
            dateTime: start.toISOString(),
            ticketPrice: price,
        }

        setSaving(true)
        try {
            if (isNew) {
                await axios.post(
                    `${API_BASE}/events`,
                    { ...fields, seatsAvailable: seats },
                    { headers: authHeaders() }
                )
            } else {
                await axios.put(
                    `${API_BASE}/events/${event._id}`,
                    { ...fields, eventCode: event.eventCode },
                    { headers: authHeaders() }
                )
            }
            goBack()
        } catch (err) {
            setError(err.response?.data?.message || 'Could not save. Please try again.')
            setSaving(false)
        }
    }

    const title = isNew ? 'Create event' : 'Edit event'
    const submitLabel = saving ? 'Saving...' : isNew ? 'Create event' : 'Save changes'

    return (
        <div className="admin-event-page">
            <button type="button" className="admin-edit-cancel admin-edit-back" onClick={goBack}>
                ← Back
            </button>

            <h1 className="admin-event-name">{title}</h1>

            {isCompleted && (
                <p className="admin-event-error">
                    This event has already started, so it can no longer be edited.
                </p>
            )}

            <form className="admin-edit-form" onSubmit={handleSubmit}>
                <label>
                    Event name
                    <input
                        type="text"
                        value={form.name}
                        onChange={update('name')}
                        required
                        disabled={isCompleted}
                    />
                </label>

                <label>
                    Venue
                    <input
                        type="text"
                        value={form.venue}
                        onChange={update('venue')}
                        required
                        disabled={isCompleted}
                    />
                </label>

                <label>
                    Category
                    <input
                        type="text"
                        placeholder="e.g. concert"
                        value={form.category}
                        onChange={update('category')}
                        required
                        disabled={isCompleted}
                    />
                </label>

                <label>
                    Date and time (IST)
                    <input
                        type="datetime-local"
                        value={form.dateTime}
                        onChange={update('dateTime')}
                        required
                        disabled={isCompleted}
                    />
                </label>

                <label>
                    Ticket price (₹)
                    <input
                        type="number"
                        min="0"
                        step="1"
                        value={form.ticketPrice}
                        onChange={update('ticketPrice')}
                        required
                        disabled={isCompleted}
                    />
                </label>

                {isNew && (
                    <label>
                        Number of seats
                        <input
                            type="number"
                            min="1"
                            step="1"
                            value={form.seatsAvailable}
                            onChange={update('seatsAvailable')}
                            required
                        />
                    </label>
                )}

                {error && <p className="admin-event-error">{error}</p>}

                <div className="admin-edit-actions">
                    <button type="button" className="admin-edit-cancel" onClick={goBack}>
                        Cancel
                    </button>
                    <button type="submit" disabled={isCompleted || saving}>
                        {submitLabel}
                    </button>
                </div>
            </form>
        </div>
    )
}
