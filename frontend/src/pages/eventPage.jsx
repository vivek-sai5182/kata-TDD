import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import axios from 'axios'
import './eventPage.css'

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

const fetchEvent = async (eventCode) => {
    const res = await axios.get(`${API_BASE}/events/by-code/${eventCode}`, {
        headers: authHeaders(),
    })
    return res.data
}

function Popup({ title, onClose, children }) {
    return (
        <div className="event-page-overlay">
            <div className="event-page-popup">
                <div className="event-page-popup-header">
                    <h2>{title}</h2>
                    <button type="button" className="event-page-popup-close" aria-label="Close" onClick={onClose}>
                        ×
                    </button>
                </div>
                {children}
            </div>
        </div>
    )
}

export default function EventPage() {
    const { eventCode } = useParams()

    const [data, setData] = useState(null)
    const [status, setStatus] = useState('loading') 
    const [message, setMessage] = useState('')
    const [actionError, setActionError] = useState('')

    const [bookOpen, setBookOpen] = useState(false)
    const [ticketsToBook, setTicketsToBook] = useState(1)
    const [booking, setBooking] = useState(false)

    const [cancelOpen, setCancelOpen] = useState(false)
    const [ticketsToCancel, setTicketsToCancel] = useState(1)
    const [cancelling, setCancelling] = useState(false)

    useEffect(() => {
        let ignore = false
        setStatus('loading')

        fetchEvent(eventCode)
            .then((result) => {
                if (ignore) return
                setData(result)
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
    useEffect(() => {
        if (!eventCode) return

        const token = encodeURIComponent(localStorage.getItem('token'))
        const source = new EventSource(`${API_BASE}/events/${eventCode}/stream?token=${token}`)

        source.addEventListener('seats', (e) => {
            const { seatsAvailable } = JSON.parse(e.data)
            setData((prev) => (prev ? { ...prev, event: { ...prev.event, seatsAvailable } } : prev))
        })

        source.addEventListener('deleted', () => {
            setStatus('notFound')
            source.close()
        })

        return () => source.close()
    }, [eventCode]) 

    const refresh = async () => {
        try {
            setData(await fetchEvent(eventCode))
        } catch (err) {
            setActionError('Could not refresh the event. Please reload the page.')
        }
    }

    if (status === 'loading') {
        return <p className="event-details-message">Loading event...</p>
    }
    if (status === 'notFound') {
        return <p className="event-details-message">This event does not exist.</p>
    }
    if (status === 'error') {
        return <p className="event-details-message">Could not load the event. Please try again.</p>
    }

    const { event, myBookings, myTickets } = data

    const hasStarted = new Date(event.dateTime) <= new Date()
    const soldOut = event.seatsAvailable === 0
    const canBook = !hasStarted && !soldOut
    const canCancel = !hasStarted && myTickets > 0

    const validBookCount =
        Number.isInteger(ticketsToBook) && ticketsToBook >= 1 && ticketsToBook <= event.seatsAvailable
    const bookTotal = validBookCount ? event.ticketPrice * ticketsToBook : 0

    const validCancelCount =
        Number.isInteger(ticketsToCancel) && ticketsToCancel >= 1 && ticketsToCancel <= myTickets

    const closeBookPopup = () => {
        setBookOpen(false)
        setTicketsToBook(1)
    }

    const closeCancelPopup = () => {
        setCancelOpen(false)
        setTicketsToCancel(1)
    }

    const handleBook = async (e) => {
        e.preventDefault()
        const count = ticketsToBook
        setBooking(true)
        setMessage('')
        setActionError('')

        try {
            await axios.post(
                `${API_BASE}/events/${event._id}/book`,
                { tickets: count },
                { headers: authHeaders() }
            )
            closeBookPopup()
            setMessage(`Booked ${count} ticket(s).`)
        } catch (err) {
            closeBookPopup()
            setActionError(err.response?.data?.message || 'Booking failed. Please try again.')
        }

        setBooking(false)
        await refresh()
    }

    const handleCancel = async (e) => {
        e.preventDefault()
        const count = ticketsToCancel
        let remaining = count
        setCancelling(true)
        setMessage('')
        setActionError('')

        try {
            for (const b of myBookings) {
                if (remaining === 0) break
                const take = Math.min(remaining, b.tickets)
                await axios.post(
                    `${API_BASE}/bookings/${b._id}/cancel`,
                    { tickets: take },
                    { headers: authHeaders() }
                )
                remaining -= take
            }
            closeCancelPopup()
            setMessage(`Cancelled ${count} ticket(s).`)
        } catch (err) {
            closeCancelPopup()
            const done = count - remaining
            const prefix = done > 0 ? `${done} ticket(s) were cancelled before the error. ` : ''
            setActionError(prefix + (err.response?.data?.message || 'Cancellation failed.'))
        }

        setCancelling(false)
        await refresh()
    }

    return (
        <div className="event-details">
            <Link to="/home" className="event-details-back">← Back to events</Link>

            <h1 className="event-details-name">{event.name}</h1>

            <dl className="event-details-list">
                <dt>Category</dt>
                <dd className="event-details-category">{event.category}</dd>

                <dt>Date and time</dt>
                <dd>{formatDateTime(event.dateTime)}</dd>

                <dt>Venue</dt>
                <dd>{event.venue}</dd>

                <dt>Ticket price</dt>
                <dd>₹{event.ticketPrice}</dd>

                <dt>Seats left</dt>
                <dd>{event.seatsAvailable}</dd>
            </dl>

            {myTickets > 0 && (
                <p className="event-page-yours">You have {myTickets} ticket(s) for this event.</p>
            )}

            {hasStarted && <p className="event-details-note">This event has already started.</p>}
            {!hasStarted && soldOut && <p className="event-details-note">This event is sold out.</p>}

            {message && <p className="event-page-success">{message}</p>}
            {actionError && <p className="event-page-error">{actionError}</p>}

            <div className="event-page-actions">
                <button
                    type="button"
                    className="event-details-book"
                    disabled={!canBook}
                    onClick={() => setBookOpen(true)}
                >
                    Book tickets
                </button>

                {myTickets > 0 && (
                    <button
                        type="button"
                        className="event-page-cancel"
                        disabled={!canCancel}
                        onClick={() => setCancelOpen(true)}
                    >
                        Cancel tickets
                    </button>
                )}
            </div>

            {bookOpen && (
                <Popup title="Book tickets" onClose={closeBookPopup}>
                    <form className="event-page-form" onSubmit={handleBook}>
                        <label>
                            Number of tickets
                            <input
                                type="number"
                                min="1"
                                max={event.seatsAvailable}
                                step="1"
                                value={ticketsToBook}
                                onChange={(e) =>
                                    setTicketsToBook(e.target.value === '' ? '' : Number(e.target.value))
                                }
                            />
                        </label>

                        <p className="event-page-total">Total: ₹{bookTotal}</p>

                        {!validBookCount && (
                            <p className="event-page-error">Choose between 1 and {event.seatsAvailable} tickets.</p>
                        )}

                        <button
                            type="submit"
                            className="event-details-book"
                            disabled={!validBookCount || booking}
                        >
                            {booking ? 'Booking...' : 'Confirm booking'}
                        </button>
                    </form>
                </Popup>
            )}

            {cancelOpen && (
                <Popup title="Cancel tickets" onClose={closeCancelPopup}>
                    <form className="event-page-form" onSubmit={handleCancel}>
                        <label>
                            Number of tickets to cancel (you have {myTickets})
                            <input
                                type="number"
                                min="1"
                                max={myTickets}
                                step="1"
                                value={ticketsToCancel}
                                onChange={(e) =>
                                    setTicketsToCancel(e.target.value === '' ? '' : Number(e.target.value))
                                }
                            />
                        </label>

                        {!validCancelCount && (
                            <p className="event-page-error">Choose between 1 and {myTickets} tickets.</p>
                        )}

                        <button
                            type="submit"
                            className="event-page-cancel"
                            disabled={!validCancelCount || cancelling}
                        >
                            {cancelling ? 'Cancelling...' : 'Confirm cancellation'}
                        </button>
                    </form>
                </Popup>
            )}
        </div>
    )
}
