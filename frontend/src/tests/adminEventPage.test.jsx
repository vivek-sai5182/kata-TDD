import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import axios from 'axios'
import AdminEventPage from '../admin/adminEventsPage'

jest.mock('axios')

const event = {
    _id: 'e1',
    eventCode: 'AB12345',
    name: 'Rock Night',
    venue: 'Hall A',
    category: 'concert',
    dateTime: new Date(Date.now() + 86400000 * 3).toISOString(),
    ticketPrice: 100,
    seatsAvailable: 10,
}

const renderPage = () =>
    render(
        <MemoryRouter initialEntries={['/admin/events/AB12345']}>
            <Routes>
                <Route path="/admin/events/:eventCode" element={<AdminEventPage />} />
                <Route path="/admin" element={<p>Admin list page</p>} />
            </Routes>
        </MemoryRouter>
    )

beforeEach(() => {
    localStorage.setItem('token', 'test-token')
    axios.get.mockResolvedValue({ data: { status: 'success', event, myBookings: [], myTickets: 0 } })
    axios.delete.mockResolvedValue({ data: { status: 'success' } })
})

test('loads the event by its code and shows its details', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Rock Night' })).toBeInTheDocument()
    expect(screen.getByText('AB12345')).toBeInTheDocument()
    expect(screen.getByText('Hall A')).toBeInTheDocument()
    expect(screen.getByText('Upcoming')).toBeInTheDocument()
    expect(axios.get).toHaveBeenCalledWith(
        expect.stringContaining('/events/by-code/AB12345'),
        expect.anything()
    )
})

test('shows Completed for an event whose start time has passed', async () => {
    axios.get.mockResolvedValue({
        data: {
            status: 'success',
            event: { ...event, dateTime: new Date(Date.now() - 86400000).toISOString() },
            myBookings: [],
            myTickets: 0,
        },
    })
    renderPage()

    expect(await screen.findByText('Completed')).toBeInTheDocument()
})

test('the Edit link opens the edit page for this event', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Rock Night' })

    expect(screen.getByRole('link', { name: /edit/i })).toHaveAttribute(
        'href',
        '/admin/events/AB12345/edit'
    )
})

test('Back to events returns to the admin list', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Rock Night' })

    userEvent.click(screen.getByRole('link', { name: /back to events/i }))

    expect(screen.getByText('Admin list page')).toBeInTheDocument()
})

test('shows the confirmation warning before deleting', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Rock Night' })

    userEvent.click(screen.getAllByRole('button', { name: /delete/i })[0])

    expect(
        screen.getByText(/the event and all of its bookings will be permanently removed/i)
    ).toBeInTheDocument()
})