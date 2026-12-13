import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import axios from 'axios'
import EventForm from '../admin/eventForm'

jest.mock('axios')

const ADMIN_LIST = 'Admin list page'
const EVENT_PAGE = 'Admin event page'

const futureEvent = {
    _id: 'e1',
    eventCode: 'AB12345',
    name: 'Rock Night',
    venue: 'Hall A',
    category: 'concert',
    dateTime: new Date(Date.now() + 86400000 * 3).toISOString(),
    ticketPrice: 100,
    seatsAvailable: 10,
}

const pastEvent = { ...futureEvent, dateTime: new Date(Date.now() - 86400000).toISOString() }

// Renders the form at a path and adds the pages it navigates to
const renderAt = (path, formRoute) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                {formRoute}
                <Route path="/admin" element={<p>{ADMIN_LIST}</p>} />
                <Route path="/admin/events/:eventCode" element={<p>{EVENT_PAGE}</p>} />
            </Routes>
        </MemoryRouter>
    )

const renderCreate = () =>
    renderAt('/admin/events/new', <Route path="/admin/events/new" element={<EventForm isNew />} />)

const renderEdit = (event = futureEvent) =>
    renderAt(
        '/admin/events/AB12345/edit',
        <Route path="/admin/events/:eventCode/edit" element={<EventForm event={event} />} />
    )

const setField = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

const fillCreateForm = (overrides = {}) => {
    setField('Event name', 'Jazz Evening')
    setField('Venue', 'Hall B')
    setField('Category', 'concert')
    setField('Date and time (IST)', '2030-12-20T10:00')
    setField('Ticket price (₹)', '250')
    setField('Number of seats', '40')
    Object.entries(overrides).forEach(([label, value]) => setField(label, value))
}

beforeEach(() => {
    localStorage.setItem('token', 'test-token')
    axios.post.mockResolvedValue({ data: { status: 'success', event: { ...futureEvent } } })
    axios.put.mockResolvedValue({ data: { status: 'success', event: { ...futureEvent } } })
})

// ---------------------------------------------------------------------------
describe('create event', () => {
    test('shows an empty form under the Create event title', () => {
        renderCreate()

        expect(screen.getByRole('heading', { name: 'Create event' })).toBeInTheDocument()
        expect(screen.getByLabelText('Event name')).toHaveValue('')
        expect(screen.getByLabelText('Number of seats')).toHaveValue(null)
    })

    test('posts the new event and returns to the admin list', async () => {
        renderCreate()
        fillCreateForm()
        userEvent.click(screen.getByRole('button', { name: 'Create event' }))

        expect(await screen.findByText(ADMIN_LIST)).toBeInTheDocument()
        expect(axios.post).toHaveBeenCalledWith(
            expect.stringContaining('/events'),
            expect.objectContaining({
                name: 'Jazz Evening',
                venue: 'Hall B',
                category: 'concert',
                ticketPrice: 250,
                seatsAvailable: 40,
            }),
            expect.anything()
        )
    })

    test('does not post when the seats field is empty', async () => {
        renderCreate()
        fillCreateForm({ 'Number of seats': '' })
        userEvent.click(screen.getByRole('button', { name: 'Create event' }))

        expect(
            await screen.findByText('Seats must be a whole number of at least 1.')
        ).toBeInTheDocument()
        expect(axios.post).not.toHaveBeenCalled()
    })

    test('does not post when the ticket price is negative', async () => {
        renderCreate()
        fillCreateForm({ 'Ticket price (₹)': '-5' })
        userEvent.click(screen.getByRole('button', { name: 'Create event' }))

        expect(await screen.findByText('Ticket price must be 0 or more.')).toBeInTheDocument()
        expect(axios.post).not.toHaveBeenCalled()
    })

    test('shows the server error message when saving fails', async () => {
        axios.post.mockRejectedValue({ response: { data: { message: 'Date and time must be a valid future date' } } })
        renderCreate()
        fillCreateForm()
        userEvent.click(screen.getByRole('button', { name: 'Create event' }))

        expect(
            await screen.findByText('Date and time must be a valid future date')
        ).toBeInTheDocument()
    })

    test('Back returns to the admin list without saving', () => {
        renderCreate()
        userEvent.click(screen.getByRole('button', { name: /back/i }))

        expect(screen.getByText(ADMIN_LIST)).toBeInTheDocument()
        expect(axios.post).not.toHaveBeenCalled()
    })
})

// ---------------------------------------------------------------------------
describe('edit event', () => {
    test('prefills the form from the event', () => {
        renderEdit()

        expect(screen.getByRole('heading', { name: 'Edit event' })).toBeInTheDocument()
        expect(screen.getByLabelText('Event name')).toHaveValue('Rock Night')
        expect(screen.getByLabelText('Venue')).toHaveValue('Hall A')
        expect(screen.getByLabelText('Category')).toHaveValue('concert')
        expect(screen.getByLabelText('Ticket price (₹)')).toHaveValue(100)
    })

    test('does not show the seats field when editing', () => {
        renderEdit()
        expect(screen.queryByLabelText('Number of seats')).not.toBeInTheDocument()
    })

    test('puts the changes with the event code and returns to the event page', async () => {
        renderEdit()
        setField('Event name', 'Rock Night Deluxe')
        userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

        expect(await screen.findByText(EVENT_PAGE)).toBeInTheDocument()
        expect(axios.put).toHaveBeenCalledWith(
            expect.stringContaining(`/events/${futureEvent._id}`),
            expect.objectContaining({
                name: 'Rock Night Deluxe',
                eventCode: 'AB12345',
            }),
            expect.anything()
        )
    })

    test('disables the fields and shows a note for an event that has started', () => {
        renderEdit(pastEvent)

        expect(screen.getByText(/already started/i)).toBeInTheDocument()
        expect(screen.getByLabelText('Event name')).toBeDisabled()
        expect(screen.getByLabelText('Venue')).toBeDisabled()
    })

    test('Back returns to the event page without saving', () => {
        renderEdit()
        userEvent.click(screen.getByRole('button', { name: /back/i }))

        expect(screen.getByText(EVENT_PAGE)).toBeInTheDocument()
        expect(axios.put).not.toHaveBeenCalled()
    })
})