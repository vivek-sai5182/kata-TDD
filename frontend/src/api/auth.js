import axios from 'axios'

const api = axios.create({
    baseURL: 'http://localhost:5000/api',
})

export const postJson = async (path, body) => {
    try {
        const res = await api.post(path, body)
        return { ok: true, status: res.status, data: res.data }
    } catch (err) {
        if (err.response) {
            return { ok: false, status: err.response.status, data: err.response.data }
        }
        return { ok: false, status: 0, data: { message: 'Cannot reach the server. Please try again.' } }
    }
}

export const saveSession = ({ token, user }) => {
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(user))
}

export const homeFor = (user) => (user.userRole === 'admin' ? '/admin' : '/home')