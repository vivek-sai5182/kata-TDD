import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import axios from 'axios'
import Home from '../pages/home'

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

const renderHome = () =>
    render(
        <MemoryRouter>
            <Home />
        </MemoryRouter>
    )

beforeEach(() => {
    localStorage.setItem('token', 'test-token')
    axios.get.mockResolvedValue({
        data: { events: [sampleEvent()], total: 1, totalPages: 1 },
    })
})

test('shows the upcoming events returned by the API', async () => {
    renderHome()

    expect(await screen.findByText('Rock Night')).toBeInTheDocument()
    expect(axios.get).toHaveBeenCalledWith(
        expect.stringContaining('/events'),
        expect.objectContaining({ params: { page: 1 } })
    )
})

test('shows a message when there are no events', async () => {
    axios.get.mockResolvedValue({ data: { events: [], total: 0, totalPages: 1 } })
    renderHome()

    expect(await screen.findByText('No upcoming events.')).toBeInTheDocument()
})

test('shows the API error message when loading fails', async () => {
    axios.get.mockRejectedValue({ response: { data: { message: 'Failed to fetch events' } } })
    renderHome()

    expect(await screen.findByText('Failed to fetch events')).toBeInTheDocument()
})

test('Previous is disabled on page 1, and Next loads page 2', async () => {
    axios.get.mockResolvedValue({
        data: { events: [sampleEvent()], total: 40, totalPages: 2 },
    })
    renderHome()
    await screen.findByText('Rock Night')

    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled()

    userEvent.click(screen.getByRole('button', { name: /next/i }))

    await waitFor(() =>
        expect(axios.get).toHaveBeenLastCalledWith(
            expect.stringContaining('/events'),
            expect.objectContaining({ params: { page: 2 } })
        )
    )
})