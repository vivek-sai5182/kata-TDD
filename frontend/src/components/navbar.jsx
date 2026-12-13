import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import './navbar.css'

const readUser = () => {
    try {
        return JSON.parse(localStorage.getItem('user'))
    } catch {
        return null
    }
}

export default function NavBar() {
    const navigate = useNavigate()
    const [confirmOpen, setConfirmOpen] = useState(false)
    const isAdmin = readUser()?.userRole === 'admin'

    const handleLogout = () => {
        localStorage.removeItem('token')
        localStorage.removeItem('user')
        setConfirmOpen(false)
        navigate('/login', { replace: true })
    }

    return (
        <>
            <nav className="navbar">
                <h2 className="navbar-title">Event Booking</h2>

                <NavLink to={isAdmin ? '/admin' : '/home'} className="navbar-link">
                    Home
                </NavLink>

                {!isAdmin && (
                    <>
                        <NavLink to="/search" className="navbar-link">
                            Search
                        </NavLink>
                        <NavLink to="/profile" className="navbar-link">
                            Profile
                        </NavLink>
                    </>
                )}

                <button type="button" className="navbar-logout" onClick={() => setConfirmOpen(true)}>
                    Logout
                </button>
            </nav>

            {confirmOpen && (
                <div className="logout-overlay">
                    <div className="logout-popup" role="dialog" aria-modal="true" aria-labelledby="logout-title">
                        <h3 id="logout-title">Do you want to logout?</h3>
                        <div className="logout-actions">
                            <button type="button" className="logout-cancel" onClick={() => setConfirmOpen(false)}>
                                Cancel
                            </button>
                            <button type="button" className="logout-confirm" onClick={handleLogout}>
                                Logout
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}