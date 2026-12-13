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
    const isAdmin = readUser()?.userRole === 'admin'

    const handleLogout = () => {
        localStorage.removeItem('token')
        localStorage.removeItem('user')
        navigate('/login', { replace: true })
    }

    return (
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

            <button type="button" className="navbar-logout" onClick={handleLogout}>
                Logout
            </button>
        </nav>
    )
}