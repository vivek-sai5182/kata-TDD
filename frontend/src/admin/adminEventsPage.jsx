import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import axios from 'axios'
import './adminEventsPage.css'

const API_BASE = 'http://localhost:5000/api'

const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('token')}`,
})

const formatDateTime = (value) =>
    new Date(value).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
    })

export default function AdminEventPage() {
    const { eventCode } = useParams()
    const navigate = useNavigate()

    const [event, setEvent] = useState(null)
    const [status, setStatus] = useState('loading') 
    const [message, setMessage] = useState('')
    const [actionError, setActionError] = useState('')

    const [seatsOpen, setSeatsOpen] = useState(false)
    const [seatsToAdd, setSeatsToAdd] = useState(1)
    const [addingSeats, setAddingSeats] = useState(false)

    const [confirmOpen, setConfirmOpen] = useState(false)
    const [deleting, setDeleting] = useState(false)

    useEffect(() => {
        let ignore = false
        setStatus('loading')

        axios
            .get(`${API_BASE}/events/by-code/${eventCode}`, { headers: authHeaders() })
            .then((res) => {
                if (ignore) return
                setEvent(res.data.event)
                setStatus('ready')
            })
            .catch((err) => {
                if (ignore) return
                setStatus(err.response?.status === 404 ? 'notFound' : 'error')
            })

        return () => {
            ignore = true
        }
    }, [eventCode])

    if (status === 'loading') {
        return <p className="admin-event-message">Loading event...</p>
    }
    if (status === 'notFound') {
        return <p className="admin-event-message">This event does not exist.</p>
    }
    if (status === 'error') {
        return <p className="admin-event-message">Could not load the event. Please try again.</p>
    }

    const isCompleted = new Date(event.dateTime) <= new Date()
    const validSeats = Number.isInteger(seatsToAdd) && seatsToAdd >= 1

    const closeSeatsPopup = () => {
        setSeatsOpen(false)
        setSeatsToAdd(1)
    }

    const handleAddSeats = async (e) => {
        e.preventDefault()
        setAddingSeats(true)
        setMessage('')
        setActionError('')

        try {
            const res = await axios.post(
                `${API_BASE}/events/${event._id}/add-seats`,
                { seats: seatsToAdd, eventCode: event.eventCode },
                { headers: authHeaders() }
            )
            setEvent((prev) => ({ ...prev, seatsAvailable: res.data.seatsAvailable }))
            setMessage(res.data.message)
            closeSeatsPopup()
        } catch (err) {
            closeSeatsPopup()
            setActionError(err.response?.data?.message || 'Could not add seats. Please try again.')
        } finally {
            setAddingSeats(false)
        }
    }

    const handleDelete = async () => {
        setDeleting(true)
        setMessage('')
        setActionError('')

        try {
            await axios.delete(`${API_BASE}/events/${event._id}`, {
                params: { eventCode: event.eventCode },
                headers: authHeaders(),
            })
            navigate('/admin')
        } catch (err) {
            setConfirmOpen(false)
            setActionError(err.response?.data?.message || 'Could not delete the event. Please try again.')
        } finally {
            setDeleting(false)
        }
    }

    return (
        <div className="admin-event-page">
            <Link to="/admin" className="admin-event-back">← Back to events</Link>

            <h1 className="admin-event-name">{event.name}</h1>

            <p className={isCompleted ? 'admin-event-status completed' : 'admin-event-status upcoming'}>
                {isCompleted ? 'Completed' : 'Upcoming'}
            </p>

            <dl className="admin-event-details">
                <dt>Event code</dt>
                <dd>{event.eventCode}</dd>

                <dt>Category</dt>
                <dd className="admin-event-category">{event.category}</dd>

                <dt>Date and time</dt>
                <dd>{formatDateTime(event.dateTime)}</dd>

                <dt>Venue</dt>
                <dd>{event.venue}</dd>

                <dt>Ticket price</dt>
                <dd>₹{event.ticketPrice}</dd>

                <dt>Seats left</dt>
                <dd>{event.seatsAvailable}</dd>
            </dl>

            <div className="admin-event-actions">
                {isCompleted ? (
                    <span className="admin-event-link admin-event-link-disabled">Edit event</span>
                ) : (
                    <Link
                        to={`/admin/events/${event.eventCode}/edit`}
                        state={{ event }}
                        className="admin-event-link"
                    >
                        Edit event
                    </Link>
                )}

                <button type="button" disabled={isCompleted} onClick={() => setSeatsOpen(true)}>
                    Add seats
                </button>

                <button type="button" className="admin-event-delete" onClick={() => setConfirmOpen(true)}>
                    Delete event
                </button>
            </div>

            {message && <p className="admin-event-success">{message}</p>}
            {actionError && <p className="admin-event-error">{actionError}</p>}

            {seatsOpen && (
                <div className="admin-event-overlay">
                    <form className="admin-event-popup" onSubmit={handleAddSeats}>
                        <div className="admin-event-popup-header">
                            <h2>Add seats</h2>
                            <button
                                type="button"
                                className="admin-event-popup-close"
                                aria-label="Close"
                                onClick={closeSeatsPopup}
                            >
                                ×
                            </button>
                        </div>

                        <label>
                            Number of seats to add
                            <input
                                type="number"
                                min="1"
                                step="1"
                                value={seatsToAdd}
                                onChange={(e) =>
                                    setSeatsToAdd(e.target.value === '' ? '' : Number(e.target.value))
                                }
                            />
                        </label>

                        {!validSeats && <p className="admin-event-error">Enter a whole number of at least 1.</p>}

                        <button type="submit" disabled={!validSeats || addingSeats}>
                            {addingSeats ? 'Adding...' : 'Add seats'}
                        </button>
                    </form>
                </div>
            )}

            {confirmOpen && (
                <div className="admin-event-overlay">
                    <div className="admin-event-popup">
                        <h2>Delete this event?</h2>
                        <p>
                            The event and all of its bookings will be permanently removed. This cannot be undone.
                        </p>
                        <div className="admin-event-popup-actions">
                            <button type="button" onClick={() => setConfirmOpen(false)} disabled={deleting}>
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="admin-event-delete"
                                onClick={handleDelete}
                                disabled={deleting}
                            >
                                {deleting ? 'Deleting...' : 'Delete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}