import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { postJson, saveSession, homeFor } from '../api/auth'
import './auth.css'

export default function Login() {
    const navigate = useNavigate()
    const [form, setForm] = useState({ email: '', password: '' })
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError('')
        setLoading(true)

        const { ok, data } = await postJson('/auth/login', form)

        setLoading(false)
        if (!ok) {
            setError(data.message || 'Login failed')
            return
        }

        saveSession(data)
        navigate(homeFor(data.user))
    }

    return (
        <div className="auth-page">
            <div className="auth-banner">
                <h1>Welcome to Kata</h1>
                <p className="subtitle">Please log in to your account</p>
            </div>
            <form className="auth-card" onSubmit={handleSubmit}>
                <h1>Log in</h1>

                <label>
                    Email
                    <input
                        type="email"
                        name="email"
                        value={form.email}
                        onChange={handleChange}
                        required
                    />
                </label>

                <label>
                    Password
                    <input
                        type="password"
                        name="password"
                        value={form.password}
                        onChange={handleChange}
                        required
                    />
                </label>

                {error && <p className="auth-error">{error}</p>}

                <button type="submit" disabled={loading}>
                    {loading ? 'Logging in...' : 'Log in'}
                </button>

                <p className="auth-switch">
                    No account? <Link to="/register">Register</Link>
                </p>
            </form>
        </div>
    )
}