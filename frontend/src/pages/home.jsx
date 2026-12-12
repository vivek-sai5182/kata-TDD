import { useEffect, useState } from 'react'
import axios from 'axios'
import EventCard from '../components/eventCard'
import './home.css'

const API_BASE = 'http://localhost:5000/api'

export default function Home() {
    const [page, setPage] = useState(1)
    const [events, setEvents] = useState([])
    const [totalPages, setTotalPages] = useState(1)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    // Reload whenever the page changes.
    useEffect(() => {
        let ignore = false
        setLoading(true)
        setError('')

        axios
            .get(`${API_BASE}/events`, {
                params: { page },
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
            })
            .then((res) => {
                if (ignore) return
                setEvents(res.data.events)
                setTotalPages(res.data.totalPages || 1)
            })
            .catch((err) => {
                if (!ignore) setError(err.response?.data?.message || 'Could not load events')
            })
            .finally(() => {
                if (!ignore) setLoading(false)
            })

        return () => {
            ignore = true
        }
    }, [page])

    return (
        <div className="user-home">
            <header className="user-home-header">
                <h1>Upcoming Events</h1>
            </header>

            {error && <p className="user-home-error">{error}</p>}
            {loading && <p className="user-home-message">Loading events...</p>}

            {!loading && !error && events.length === 0 && (
                <p className="user-home-message">No upcoming events.</p>
            )}

            {!loading && events.length > 0 && (
                <div className="user-home-grid">
                    {events.map((event) => (
                        <EventCard key={event._id} event={event} />
                    ))}
                </div>
            )}

            <div className="user-home-pager">
                <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
                    Previous
                </button>
                <span>
                    Page {page} of {totalPages}
                </span>
                <button
                    type="button"
                    disabled={page >= totalPages || loading}
                    onClick={() => setPage(page + 1)}
                >
                    Next
                </button>
            </div>
        </div>
    )
}
