import { useEffect, useState } from 'react'
import axios from 'axios'
import EventCard from '../components/eventCard'
import './search.css'

const API_BASE = 'http://localhost:5000/api'

const emptyFilters = {
    name: '',
    venue: '',
    category: '',
    dateFrom: '',
    dateTo: '',
    minPrice: '',
    maxPrice: '',
}

const buildParams = (filters, page) => {
    const params = { page }

    if (filters.name.trim()) params.name = filters.name.trim()
    if (filters.venue.trim()) params.venue = filters.venue.trim()
    if (filters.category.trim()) params.category = filters.category.trim()

    if (filters.dateFrom) params.dateFrom = `${filters.dateFrom}T00:00:00+05:30`
    if (filters.dateTo) params.dateTo = `${filters.dateTo}T23:59:59+05:30`

    if (filters.minPrice !== '') params.minPrice = filters.minPrice
    if (filters.maxPrice !== '') params.maxPrice = filters.maxPrice

    return params
}

export default function SearchPage() {
    const [form, setForm] = useState(emptyFilters)
    const [filters, setFilters] = useState(emptyFilters) 
    const [page, setPage] = useState(1)

    const [events, setEvents] = useState([])
    const [total, setTotal] = useState(0)
    const [totalPages, setTotalPages] = useState(1)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    useEffect(() => {
        let ignore = false
        setLoading(true)
        setError('')

        axios
            .get(`${API_BASE}/events/search`, {
                params: buildParams(filters, page),
                headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
            })
            .then((res) => {
                if (ignore) return
                setEvents(res.data.events)
                setTotal(res.data.total)
                setTotalPages(res.data.totalPages || 1)
            })
            .catch((err) => {
                if (!ignore) setError(err.response?.data?.message || 'Search failed')
            })
            .finally(() => {
                if (!ignore) setLoading(false)
            })

        return () => {
            ignore = true
        }
    }, [filters, page])

    const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

    const handleSubmit = (e) => {
        e.preventDefault()
        setFilters(form)
        setPage(1)
    }

    const handleReset = () => {
        setForm(emptyFilters)
        setFilters(emptyFilters)
        setPage(1)
    }

    return (
        <div className="user-home">
            <header className="user-home-header">
                <h1>Search events</h1>
            </header>

            <form className="search-form" onSubmit={handleSubmit}>
                <label>
                    Name
                    <input type="text" name="name" value={form.name} onChange={handleChange} />
                </label>

                <label>
                    Venue
                    <input type="text" name="venue" value={form.venue} onChange={handleChange} />
                </label>

                <label>
                    Category
                    <input
                        type="text"
                        name="category"
                        placeholder="e.g. concert"
                        value={form.category}
                        onChange={handleChange}
                    />
                </label>

                <label>
                    From date
                    <input type="date" name="dateFrom" value={form.dateFrom} onChange={handleChange} />
                </label>

                <label>
                    To date
                    <input type="date" name="dateTo" value={form.dateTo} onChange={handleChange} />
                </label>

                <label>
                    Min price (₹)
                    <input
                        type="number"
                        name="minPrice"
                        min="0"
                        step="any"
                        value={form.minPrice}
                        onChange={handleChange}
                    />
                </label>

                <label>
                    Max price (₹)
                    <input
                        type="number"
                        name="maxPrice"
                        min="0"
                        step="any"
                        value={form.maxPrice}
                        onChange={handleChange}
                    />
                </label>

                <div className="search-form-actions">
                    <button type="submit">Search</button>
                    <button type="button" onClick={handleReset}>
                        Clear
                    </button>
                </div>
            </form>

            {error && <p className="user-home-error">{error}</p>}
            {loading && <p className="user-home-message">Searching...</p>}

            {!loading && !error && (
                <p className="user-home-message">
                    {total} event(s) found
                </p>
            )}

            {!loading && !error && events.length > 0 && (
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