import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import axios from 'axios'
import AdminHome from '../admin/adminHome'

jest.mock('axios')

const sampleEvent = (overrides = {}) => ({
    _id: '1',
    eventCode: 'AB12345',
    name: 'Rock Night',
    venue: 'Hall A',
    category: 'concert',
    dateTime: new Date(Date.now() + 86400000).toISOString(),
    ticketPrice: 100,
    seatsAvailable: 10,
    ...overrides,
})

const renderAdminHome = () =>
    render(
        <MemoryRouter>
            <AdminHome />
        </MemoryRouter>
    )

beforeEach(() => {
    localStorage.setItem('token', 'test-token')
    axios.get.mockResolvedValue({
        data: { events: [sampleEvent()], total: 1, totalPages: 1 },
    })
})

test('loads upcoming events by default and shows them', async () => {
    renderAdminHome()

    expect(await screen.findByText('Rock Night')).toBeInTheDocument()
    expect(axios.get).toHaveBeenCalledWith(
        expect.stringContaining('/events/admin'),
        expect.objectContaining({ params: { status: 'upcoming', page: 1 } })
    )
})

test('choosing completed events requests status=completed', async () => {
    renderAdminHome()
    await screen.findByText('Rock Night')

    userEvent.selectOptions(screen.getByRole('combobox'), 'completed')

    await waitFor(() =>
        expect(axios.get).toHaveBeenLastCalledWith(
            expect.stringContaining('/events/admin'),
            expect.objectContaining({ params: { status: 'completed', page: 1 } })
        )
    )
})

test('the Create event link points to the new event form', async () => {
    renderAdminHome()
    await screen.findByText('Rock Night')

    expect(screen.getByRole('link', { name: /create event/i })).toHaveAttribute(
        'href',
        '/admin/events/new'
    )
})

test('each event card links to its admin page', async () => {
    renderAdminHome()
    await screen.findByText('Rock Night')

    expect(screen.getByRole('link', { name: /rock night/i })).toHaveAttribute(
        'href',
        '/admin/events/AB12345'
    )
})