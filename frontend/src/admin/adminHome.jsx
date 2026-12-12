import { useEffect, useState } from 'react'
import { useNavigate,Link } from 'react-router-dom'
import axios from 'axios'
import EventCard from '../components/eventCard'
import './adminHome.css'

const API_BASE = 'http://localhost:5000/api'

export default function AdminHome() {
    const navigate = useNavigate()
    const [listStatus, setListStatus] = useState('upcoming')
    const [page, setPage] = useState(1)
    const [events, setEvents] = useState([])
    const [totalPages, setTotalPages] = useState(1)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    // Reload whenever the dropdown or the page changes.
    useEffect(() => {
        let ignore = false
        setLoading(true)
        setError('')

        axios
            .get(`${API_BASE}/events/admin`, {
                params: { status: listStatus, page },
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
    }, [listStatus, page])

    const handleStatusChange = (e) => {
        setListStatus(e.target.value)
        setPage(1)
    }

    return (
        <div className="admin-home">
            <header className="admin-home-header">
                <h1>Events</h1>
                <Link to="/admin/events/new" className="admin-home-create">
                    Create event
                </Link>
            </header>

            <div className="admin-home-filter">
                <label>
                    Show
                    <select value={listStatus} onChange={handleStatusChange}>
                        <option value="upcoming">Upcoming events</option>
                        <option value="completed">Completed events</option>
                    </select>
                </label>
            </div>

            {error && <p className="admin-home-error">{error}</p>}
            {loading && <p className="admin-home-message">Loading events...</p>}

            {!loading && !error && events.length === 0 && (
                <p className="admin-home-message">No {listStatus} events.</p>
            )}

            {!loading && events.length > 0 && (
                <div className="admin-home-grid">
                    {events.map((event) => (
                        <EventCard key={event._id} event={event} isAdmin />
                    ))}
                </div>
            )}

            <div className="admin-home-pager">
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