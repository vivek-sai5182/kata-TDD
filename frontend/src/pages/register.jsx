import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { postJson, saveSession } from '../api/auth'
import './auth.css'

export default function Register() {
    const navigate = useNavigate()
    const [form, setForm] = useState({ username: '', email: '', password: '' })
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError('')
        setLoading(true)

        const { ok, data } = await postJson('/auth/register', form)

        setLoading(false)
        if (!ok) {
            setError(data.message || 'Registration failed')
            return
        }

        saveSession(data)
        navigate('/home')
    }

    return (
        <div className="auth-page">
            <div className="auth-banner">
                <h1>Welcome to Kata</h1>
                <p className='subtitle'>Please Create an account to start.</p>
            </div>
            <form className="auth-card" onSubmit={handleSubmit}>
                <h1>Create account</h1>

                <label>
                    Username
                    <input
                        type="text"
                        name="username"
                        value={form.username}
                        onChange={handleChange}
                        required
                    />
                </label>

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
                    {loading ? 'Creating account...' : 'Register'}
                </button>

                <p className="auth-switch">
                    Already registered? <Link to="/login">Log in</Link>
                </p>
            </form>
        </div>
    )
}