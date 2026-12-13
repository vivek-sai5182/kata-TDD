import { useEffect, useState } from 'react'
import {useNavigate, usNavigate} from 'react-router-dom'
import axios from 'axios'
import EventCard from '../components/eventCard'
import './profile.css'

const API_BASE = 'http://localhost:5000/api'

const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('token')}`,
})

export default function Profile() {
    const navigate = useNavigate()
    const [user, setUser] = useState(null)
    const [bookings, setBookings] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    useEffect(() => {
        let ignore = false
        setLoading(true)
        setError('')

        Promise.all([
            axios.get(`${API_BASE}/auth/me`, { headers: authHeaders() }),
            axios.get(`${API_BASE}/bookings/me`, { headers: authHeaders() }),
        ])
            .then(([userRes, bookingsRes]) => {
                if (ignore) return
                setUser(userRes.data.user)
                setBookings(bookingsRes.data.bookings)
            })
            .catch((err) => {
                if (!ignore) setError(err.response?.data?.message || 'Could not load your profile')
            })
            .finally(() => {
                if (!ignore) setLoading(false)
            })

        return () => {
            ignore = true
        }
    }, [])
    
    if (loading) return <p className="user-home-message">Loading profile...</p>
    if (error) return <p className="user-home-error">{error}</p>

    return (
        <div className="user-home">
            <header className="user-home-header">
                <h1>My Profile</h1>
            </header>

            <section className="profile-details">
                <h2>User details</h2>
                <dl>
                    <dt>Username</dt>
                    <dd>{user.username}</dd>

                    <dt>Email</dt>
                    <dd>{user.email}</dd>

                    <dt>Role</dt>
                    <dd>{user.userRole}</dd>
                </dl>
            </section>

            <section className="profile-bookings">
                <h2>My bookings</h2>

                {bookings.length === 0 && <p className="user-home-message">No bookings yet.</p>}

                <div className="user-home-grid">
                    {bookings.map((b) => (
                        <div key={b._id}>
                            {b.event && <EventCard event={b.event} />}
                            <p>
                                Tickets: {b.tickets} · Total: ₹{b.totalPrice} · {b.status}
                            </p>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    )
}