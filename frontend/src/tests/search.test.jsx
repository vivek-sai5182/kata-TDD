import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import axios from 'axios'
import SearchPage from '../pages/search'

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

const renderSearch = () =>
    render(
        <MemoryRouter>
            <SearchPage />
        </MemoryRouter>
    )

beforeEach(() => {
    localStorage.setItem('token', 'test-token')
    axios.get.mockResolvedValue({
        data: { events: [sampleEvent()], total: 1, totalPages: 1 },
    })
})

test('loads all upcoming events on first visit with only the page param', async () => {
    renderSearch()

    expect(await screen.findByText('Rock Night')).toBeInTheDocument()
    expect(axios.get).toHaveBeenCalledWith(
        expect.stringContaining('/events/search'),
        expect.objectContaining({ params: { page: 1 } })
    )
})

test('shows how many events were found', async () => {
    renderSearch()

    expect(await screen.findByText('1 event(s) found')).toBeInTheDocument()
})

test('sends the typed filters as query params when Search is clicked', async () => {
    renderSearch()
    await screen.findByText('Rock Night')

    userEvent.type(screen.getByLabelText(/^name$/i), '  rock  ')
    userEvent.type(screen.getByLabelText(/^venue$/i), 'Hall A')
    userEvent.type(screen.getByLabelText(/^category$/i), 'concert')
    fireEvent.change(screen.getByLabelText(/min price/i), { target: { value: '50' } })
    fireEvent.change(screen.getByLabelText(/max price/i), { target: { value: '500' } })
    userEvent.click(screen.getByRole('button', { name: /search/i }))

    await waitFor(() =>
        expect(axios.get).toHaveBeenLastCalledWith(
            expect.stringContaining('/events/search'),
            expect.objectContaining({
                params: {
                    name: 'rock',
                    venue: 'Hall A',
                    category: 'concert',
                    minPrice: '50',
                    maxPrice: '500',
                    page: 1,
                },
            })
        )
    )
})

test('turns the chosen dates into whole IST days', async () => {
    renderSearch()
    await screen.findByText('Rock Night')

    fireEvent.change(screen.getByLabelText(/from date/i), { target: { value: '2026-12-20' } })
    fireEvent.change(screen.getByLabelText(/to date/i), { target: { value: '2026-12-25' } })
    userEvent.click(screen.getByRole('button', { name: /search/i }))

    await waitFor(() =>
        expect(axios.get).toHaveBeenLastCalledWith(
            expect.stringContaining('/events/search'),
            expect.objectContaining({
                params: expect.objectContaining({
                    dateFrom: '2026-12-20T00:00:00+05:30',
                    dateTo: '2026-12-25T23:59:59+05:30',
                }),
            })
        )
    )
})

test('leaves out blank filters', async () => {
    renderSearch()
    await screen.findByText('Rock Night')

    userEvent.type(screen.getByLabelText(/^name$/i), '   ')
    userEvent.click(screen.getByRole('button', { name: /search/i }))

    await waitFor(() =>
        expect(axios.get).toHaveBeenLastCalledWith(
            expect.stringContaining('/events/search'),
            expect.objectContaining({ params: { page: 1 } })
        )
    )
})

test('Clear empties the form and searches again with no filters', async () => {
    renderSearch()
    await screen.findByText('Rock Night')

    userEvent.type(screen.getByLabelText(/^name$/i), 'rock')
    userEvent.click(screen.getByRole('button', { name: /search/i }))
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2))

    userEvent.click(screen.getByRole('button', { name: /clear/i }))

    expect(screen.getByLabelText(/^name$/i)).toHaveValue('')
    await waitFor(() =>
        expect(axios.get).toHaveBeenLastCalledWith(
            expect.stringContaining('/events/search'),
            expect.objectContaining({ params: { page: 1 } })
        )
    )
})

test('shows the API error message when the search fails', async () => {
    axios.get.mockRejectedValue({ response: { data: { message: 'minPrice must be less than or equal to maxPrice' } } })
    renderSearch()

    expect(
        await screen.findByText('minPrice must be less than or equal to maxPrice')
    ).toBeInTheDocument()
})