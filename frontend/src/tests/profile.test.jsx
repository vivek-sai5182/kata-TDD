import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import axios from 'axios'
import Profile from '../pages/profile'

jest.mock('axios')

const user = {
    id: 'u1',
    username: 'vivek',
    email: 'vivek@test.com',
    userRole: 'user',
}

const booking = (overrides = {}) => ({
    _id: 'b1',
    tickets: 2,
    totalPrice: 200,
    status: 'confirmed',
    bookedAt: new Date().toISOString(),
    event: {
        _id: 'e1',
        eventCode: 'AB12345',
        name: 'Rock Night',
        venue: 'Hall A',
        category: 'concert',
        dateTime: new Date(Date.now() + 86400000).toISOString(),
        ticketPrice: 100,
        seatsAvailable: 8,
    },
    ...overrides,
})

const renderProfile = () =>
    render(
        <MemoryRouter>
            <Profile />
        </MemoryRouter>
    )

// Profile calls /auth/me and /bookings/me at the same time, so answer each URL
const mockApi = ({ bookings = [booking()] } = {}) => {
    axios.get.mockImplementation((url) => {
        if (url.endsWith('/auth/me')) return Promise.resolve({ data: { user } })
        if (url.endsWith('/bookings/me')) return Promise.resolve({ data: { bookings } })
        return Promise.reject(new Error(`Unexpected call to ${url}`))
    })
}

beforeEach(() => {
    localStorage.setItem('token', 'test-token')
})

test('shows the logged-in user\'s username, email and role', async () => {
    mockApi()
    renderProfile()

    expect(await screen.findByText('vivek')).toBeInTheDocument()
    expect(screen.getByText('vivek@test.com')).toBeInTheDocument()
    expect(screen.getByText('user')).toBeInTheDocument()
})

test('shows each booked event as an event card', async () => {
    mockApi()
    renderProfile()

    expect(await screen.findByText('Rock Night')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /rock night/i })).toHaveAttribute(
        'href',
        '/events/AB12345'
    )
})

test('shows tickets, total and status for each booking', async () => {
    mockApi()
    renderProfile()

    expect(
        await screen.findByText('Tickets: 2 · Total: ₹200 · confirmed')
    ).toBeInTheDocument()
})

test('shows a booking that has no event without crashing', async () => {
    mockApi({ bookings: [booking({ event: null })] })
    renderProfile()

    expect(await screen.findByText('Tickets: 2 · Total: ₹200 · confirmed')).toBeInTheDocument()
    expect(screen.queryByText('Rock Night')).not.toBeInTheDocument()
})

test('shows the API error message when the profile cannot load', async () => {
    axios.get.mockRejectedValue({ response: { data: { message: 'Session is invalid or has expired.' } } })
    renderProfile()

    expect(await screen.findByText('Session is invalid or has expired.')).toBeInTheDocument()
})