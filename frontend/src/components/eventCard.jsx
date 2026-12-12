// src/components/EventCard.jsx
import { Link } from 'react-router-dom'
import '../styles/eventCard.css'

const formatDateTime = (value) =>
    new Date(value).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
    })

export default function EventCard({ event, isAdmin = false }) {
    const isCompleted = new Date(event.dateTime) <= new Date()

    const clickable = isAdmin || !isCompleted
    const path = isAdmin ? `/admin/events/${event.eventCode}` : `/events/${event.eventCode}`
    const stateClass = isCompleted ? 'event-card-completed' : 'event-card-upcoming'

    const content = (
        <>
            <h3 className="event-card-name">{event.name}</h3>
            <p className="event-card-date">{formatDateTime(event.dateTime)}</p>
            <p className="event-card-venue">{event.venue}</p>
            <div className="event-card-footer">
                <span className="event-card-category">{event.category}</span>
                <span className="event-card-price">₹{event.ticketPrice}</span>
            </div>
        </>
    )

    if (!clickable) {
        return <div className={`event-card ${stateClass} event-card-static`}>{content}</div>
    }

    return (
        <Link to={path} className={`event-card ${stateClass}`}>
            {content}
        </Link>
    )
}