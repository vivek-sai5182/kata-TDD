# Event Ticket Booking System

A full-stack MERN (MongoDB, Express, React, Node.js) Event Ticket Booking application featuring JWT authentication, role-based access control (`user` and `admin`),real time ticket booking with atomic seat reservations, partial ticket cancellations, and live seat-count streaming.

---

## Backend

### Authentication
All protected endpoints require the `Authorization: Bearer <token>` header. Endpoints marked **Admin** additionally verify that the authenticated user's role is `admin`.

### Auth Endpoints

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Creates a user with role `user` and returns a JWT token. The role cannot be set from the request body. |
| `POST` | `/api/auth/login` | Public | Validates email and password and returns a JWT token along with the user object. |
| `GET` | `/api/auth/me` | Logged in | Returns the logged-in user's username, email, and role. |

### Events Endpoints

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/events` | Admin | Creates a new event. The event date must be in the future; `eventCode` is generated automatically by the server. |
| `GET` | `/api/events` | Logged in | Lists upcoming events ordered soonest first. Supports `page` (default `1`) and `limit` (default `20`, max `25`). |
| `GET` | `/api/events/search` | Logged in | Searches upcoming events with filters: `name` and `venue` (partial, case-insensitive), `category`, `dateFrom`/`dateTo`, and `minPrice`/`maxPrice`. Supports pagination. |
| `GET` | `/api/events/admin` | Admin | Lists events for the admin dashboard filtered by `status=upcoming` (default) or `status=completed`. |
| `GET` | `/api/events/by-code/:eventCode` | Logged in | Returns a single event (case-insensitive `eventCode`) and the logged-in user's confirmed tickets for it. |
| `PUT` | `/api/events/:id` | Admin | Updates `name`, `venue`, `category`, `dateTime`, or `ticketPrice`. Requires `eventCode` in the body. Seats cannot be modified here, and started events cannot be edited. |
| `DELETE` | `/api/events/:id?eventCode=...` | Admin | Deletes the event and all associated bookings. Requires `eventCode` in the query string. |
| `POST` | `/api/events/:id/add-seats` | Admin | Adds seats to an upcoming event. Body: `{ "seats": 50, "eventCode": "..." }`. Disabled for started events. |
| `POST` | `/api/events/:id/book` | Logged in | Books tickets (`{ "tickets": 2 }`). Atomically decrements `seatsAvailable` to prevent overbooking and calculates `totalPrice` (`ticketPrice × tickets`). |
| `GET` | `/api/events/:eventCode/stream?token=...` | Logged in (token in query) | Opens a live Server-Sent Events (SSE) stream pushing real-time seat count updates. |

### Bookings Endpoints

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bookings/me` | Logged in | Lists the user's bookings newest first, populated with the event's name, venue, date, ticket price, and event code. |
| `POST` | `/api/bookings/:id/cancel` | Booking owner | Cancels some or all tickets (`{ "tickets": 2 }`) before the event starts and returns the cancelled seats to the event. Returns `404` for other users. |

---

## Frontend

### Pages & Components

| Page / Component | Route | Access | Description |
| :--- | :--- | :--- | :--- |
| **Login & Register** | `/login`, `/register` | Public | Authenticates or registers a user, stores `token` and `user` in `localStorage`, and redirects admins to `/admin` and users to `/home`. |
| **Home** | `/home` | User | Lists upcoming events in pages of 20 with Previous/Next pagination controls. Clicking any event card opens its event page. |
| **Search** | `/search` | User | Filter form supporting name, venue, category, IST date range, and price range (only filled fields are sent). Includes a **Clear** reset button, match count, and inline API error display. |
| **Profile** | `/profile` | User | Displays the user's username, email, and role followed by all bookings rendered as event cards with ticket count, total price, and booking status. |
| **Event Page** | `/events/:eventCode` | User | Displays event details, live-updating seat count, and the user's confirmed tickets. Includes a **Book tickets** popup (`1` to seats left, live total, disabled if sold out/started) and a **Cancel tickets** popup (cancels oldest bookings first, shown only if user holds tickets, disabled if started). |
| **Admin Home** | `/admin` | Admin | Lists upcoming or completed events with a status dropdown switcher and a **Create event** action. Each card links to that event's admin page. |
| **Admin Event Page** | `/admin/events/:eventCode` | Admin | Displays event code, status, and details. Includes **Edit event** (passes event via link state without extra fetches; disabled if started), **Add seats** popup (updates count live; disabled if started), and **Delete event** with confirmation. |
| **Event Form (Create / Edit)** | `/admin/events/new`, `/admin/events/:eventCode/edit` | Admin | Shared form validating required fields, valid date, price `>= 0`, and whole seats `>= 1` on create. Create (`POST`) includes seat count and returns to `/admin`; Edit (`PUT`) pre-fills current details without seats and returns to `/admin/events/:eventCode`. |
| **Navigation Bar** | All authenticated routes | Logged in | Hidden on `/login` and `/register`. Admins see **Home** and **Logout**; users also see **Search** and **Profile**. **Logout** asks for confirmation before clearing `localStorage`. |
| **Event Card** | Reusable component | Logged in | Shared card used on Home, Search, Profile, and Admin pages showing event name, date, venue, category, and ticket price. Links to the event page for upcoming events and all admin events. |

## Enhancements & Refinements Beyond the Base Specification

While implementing all core requirements from the assessment, I introduced several architectural improvements and user-experience refinements to make the system closer to a production-grade ticketing platform:

1. **Real-Time Seat Count Streaming (Server-Sent Events)**
   * Instead of requiring users to refresh or poll the API while viewing an event, I added an SSE endpoint (`GET /api/events/:eventCode/stream`) connected to an in-memory subscriber manager (`seatStream.js`).
   * Whenever any user books or cancels tickets—or an admin adds seats or deletes an event—the server immediately pushes the updated `seatsAvailable` count to all clients currently viewing that event page.

2. **Partial Ticket Cancellation & Oldest-First Event-Level Cancellation**
   * Rather than forcing users to cancel an entire booking at once, I updated `POST /api/bookings/:id/cancel` to accept a specific `tickets` count, decrementing the booking's ticket count and total price proportionally and marking the record `cancelled` only when zero tickets remain.
   * On the Event Page (`/events/:eventCode`), users can cancel a chosen number of tickets across multiple separate bookings for that event; the frontend automatically processes those cancellations one booking at a time, oldest first.

3. **Unified Profile & Booking History View**
   * Instead of splitting user details and booking history across separate views, I combined them into a single `/profile` page (`GET /api/auth/me` + `GET /api/bookings/me`), displaying the user's account details at the top followed by all their bookings rendered with the shared `EventCard` component, ticket count, total price, and status.

4. **Dedicated Admin & User Interfaces with Lifecycle Filtering**
   * Rather than sharing a single dashboard with conditional buttons, I built separate interfaces for regular users (`/home`, `/search`, `/events/:eventCode`, `/profile`) and admins (`/admin`, `/admin/events/:eventCode`, `/admin/events/new`, `/admin/events/:eventCode/edit`).
   * Added `GET /api/events/admin` with a status filter so admins can switch between **Upcoming** and **Completed** events, while automatically locking edit and add-seats actions once an event has started.

5. **Server-Generated Unique Event Codes & Confirmation Guard**
   * Instead of relying on admins to manually invent unique event codes, the backend automatically generates a unique `eventCode` upon creation (`generateEventCode.js`) with collision retries.
   * To prevent accidental destructive changes, admin edit, delete, and add-seats endpoints verify the event's `eventCode` before applying changes.

6. **Atomic Concurrency Protection & Rollback Safeguards**
   * Implemented conditional atomic `findOneAndUpdate` operations for both seat deductions (`seatsAvailable: { $gte: tickets }`) and ticket cancellations (matching exact current ticket counts) so concurrent requests cannot oversell seats or double-refund tickets.
   * Added manual rollback steps if a secondary database write fails mid-operation.

7. **Pagination & Frontend Automated Test Suite**
   * Added `page` and `limit` pagination (default 20, max 25) across event listings and search endpoints.
   * Extended TDD beyond the backend API by writing 6 frontend test suites with React Testing Library (`home`, `search`, `profile`, `adminHome`, `adminEventPage`, `eventForm`) alongside a unified test runner (`reports/run-tests.js`) that outputs structured results to `reports/test-reports.json`

## Project Overview

The **Event Ticket Booking System** is a full-stack web application built with **Node.js, Express, MongoDB, and React** following a Test-Driven Development (TDD) workflow. It allows users to browse, search, book, and cancel tickets for upcoming events with real-time seat updates, while giving administrators dedicated tools to manage the full lifecycle of events and seat inventory.

---

### What Users Can Do

* **Register & Authenticate:** Create a new user account or log in using JWT-based authentication.
* **Browse Upcoming Events:** View paginated lists of upcoming events (sorted soonest first) on the home dashboard.
* **Search & Filter Events:** Filter upcoming events by name, venue, category, date range (in IST), and ticket price range.
* **View Event Details & Live Seat Count:** Open any event's detail page to check pricing, venue, schedule, personal confirmed tickets, and real-time seat availability streamed via Server-Sent Events (SSE).
* **Book Tickets:** Reserve one or more tickets up to the available seat count (automatically disabled if the event is sold out or has already started).
* **Cancel Tickets & View History:** View all past and active bookings under the profile page, or cancel some or all tickets directly from the event page or profile before the event begins.

---

### What Admins Can Do

* **Manage Event Lifecycle:** View separate lists of **Upcoming** and **Completed** events from the admin dashboard.
* **Create Events:** Publish new future events with a name, venue, category, date/time, ticket price, and initial seat count (with a unique `eventCode` generated automatically by the server).
* **Edit Upcoming Events:** Update event details (name, venue, category, schedule, or price) for events that have not yet started, verified via the event's `eventCode`.
* **Add Seats:** Increase seat capacity for upcoming events at any time, immediately broadcasting the updated availability to connected users.
* **Delete Events:** Remove an event along with all of its associated bookings after confirmation.

---

### Application Workflow

1. **Authentication & Role Routing:**
   * A visitor logs in or registers on `/login` or `/register`.
   * The backend validates credentials, issues a signed JWT, and returns the user's role (`user` or `admin`).
   * The frontend stores the session and routes admins to `/admin` and regular users to `/home`.

2. **Event Discovery & Search (User):**
   * Authenticated users browse upcoming events on `/home` or filter results on `/search`.
   * Selecting an event opens `/events/:eventCode`, which loads the event details, the user's existing confirmed tickets, and opens a live SSE stream (`/api/events/:eventCode/stream`) to reflect seat changes in real time.

3. **Atomic Booking & Cancellation (User):**
   * **Booking:** When a user books tickets (`POST /api/events/:id/book`), MongoDB executes an atomic `findOneAndUpdate` to decrement `seatsAvailable` only if enough seats remain and the event has not started, preventing double-booking under concurrent requests.
   * **Cancellation:** Before an event starts, a user can cancel part or all of their tickets (`POST /api/bookings/:id/cancel`). Cancelled seats are immediately returned to the event's pool and pushed to active SSE listeners.

4. **Event Administration (Admin):**
   * Admins manage inventory from `/admin` and `/admin/events/:eventCode`.
   * Mutating actions (`PUT`, `DELETE`, `POST /add-seats`) require the event's `eventCode` as a confirmation guard and are automatically blocked for events whose start time has passed.

## Prerequisites & Local Setup

### System Requirements
* **Node.js:** v18 or higher (ES Modules `"type": "module"` enabled in backend)
* **npm:** v9 or higher
* **MongoDB:** Local MongoDB Community Server running on `mongodb://localhost:27017` (or a MongoDB Atlas URI)

### Backend Dependencies (`backend/package.json`)
* **Runtime:** `express`, `mongoose`, `bcryptjs`, `jsonwebtoken`, `cors`, `dotenv`
* **Testing:** `jest`, `supertest`

### Frontend Dependencies (`frontend/package.json`)
* **Runtime:** `react`, `react-dom`, `react-router-dom`, `axios`, `react-scripts`
* **Testing:** `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`

---

### Installation & Running Locally

1. **Clone the repository:**
   ```bash
   git clone https://github.com/vivek-sai5182/kata-TDD.git
   cd kata-TDD
   ```

2. **Backend Setup (`backend/`):**
   ```bash
   cd backend
   npm install
   ```
   Create a `.env` file inside `backend/`:
   ```env
   PORT=5000
   MONGO_URI=mongodb://127.0.0.1:27017/event_booking
   MONGO_URI_TEST=mongodb://127.0.0.1:27017/event_booking_test
   JWT_SECRET=your_super_secret_jwt_key
   JWT_EXPIRES_IN=7d
   ```
   Start the backend server:
   ```bash
   npm start
   ```

3. **Frontend Setup (`frontend/`):**
   ```bash
   cd ../frontend
   npm install
   npm start
   ```
   The React app will run at `http://localhost:3000`.

---

## Test Report

Automated tests cover both the backend REST API (Jest + Supertest) and the frontend React components (Jest + React Testing Library), including atomic concurrency/race-condition tests for simultaneous ticket bookings and cancellations.

### Running Tests & Generating the Report
```bash
# Run backend tests
cd backend && npm test

# Run frontend tests
cd frontend && npm test -- --watchAll=false

# Run full suite and export JSON report to reports/test-reports.json
node reports/run-tests.js
```

### Summary of Test Suites (`reports/test-reports.json`)

| Layer | Test Suites | Coverage Areas |
| :--- | :--- | :--- |
| **Backend (`backend/tests/`)** | Auth, Events, Bookings, Concurrency / Race Conditions, Utilities | Registration/login validation, JWT & admin role guards, event CRUD, search filters, atomic seat deduction, partial cancellation, SSE stream events |
| **Frontend (`frontend/src/__tests__/`)** | `home`, `search`, `profile`, `adminHome`, `adminEventPage`, `eventForm` | Role routing, pagination, search query construction, booking & oldest-first cancellation modals, admin lifecycle controls, form validation |

*(Full machine-readable execution results are saved in [`reports/test-reports.json`](./reports/test-reports.json).)*

## Application Screenshots

### User Interface

#### 1. User Home Dashboard (Upcoming Events)
Displays all upcoming events sorted chronologically with real-time seat counts and quick access to event details.
![User Home Page](./screenshots/user-home.png)

#### 2. Search & Filter Events
Allows users to filter upcoming events by event name, venue, category, date range, and ticket price range.
![User Search Page](./screenshots/user-search.png)

#### 3. Event Details & Real-Time Booking / Cancellation
Shows event details alongside live seat updates streamed via Server-Sent Events (SSE), enabling users to book new tickets or cancel existing ones oldest-first.
![User Event Page](./screenshots/user-eventPage.png)

#### 4. User Profile & Booking History
Unified profile view displaying account information along with all confirmed and cancelled bookings, ticket counts, and total prices.
![User Profile Page](./screenshots/user-profile.png)

---

### Admin Interface

#### 5. Admin Dashboard (Completed Events View)
Provides administrators with lifecycle filtering to inspect both upcoming and completed events.
![Admin Home Page](./screenshots/admin-home.png)

#### 6. Admin Event Management Page
Allows administrators to add seats to upcoming events, navigate to edit event details, or delete events with `eventCode` confirmation guards.
![Admin Event Page](./screenshots/admin-eventPage.png)

#### 7. Create Event Form
Form interface for publishing new events with validation for future dates, pricing, and initial seat inventory.
![Create Event Page](./screenshots/admin-createEvent.png)

## My AI Usage

### Tools I used

- **Claude (Anthropic)**, through two conversations on claude.ai. Both are exported unedited in the `prompts/` folder.

### How I used it

- **Planning before code.** For each feature I described the behaviour I wanted and discussed the approach first: booking rules, partial ticket cancellation, the SSE plan for live seat counts, and the event form design. I wrote code only after I agreed on the plan.
- **Step-by-step generation.** I asked for files one at a time (models, utilities, routes, tests, then frontend pages) and reviewed each one before using it.
- **Requirement checking.** I gave Claude the assessment PDF and my code and asked what was missing or wrong. I decided which findings to fix and which to keep as deliberate design choices.
- **Testing.** I asked for Jest and supertest suites for authentication, events, bookings, and race conditions on seat booking. I ran them myself and reported failures back, which led to fixes. I also wrote the test runner that produces the JSON report.
- **Debugging.** I shared the actual error output and the relevant code. Most fixes came from reading the real error rather than guessing.

### Decisions I made myself

- Protecting routes once at the router level in `app.js`, not on each route.
- Using atomic `findOneAndUpdate` with conditional filters for seat booking and cancellation, so overselling and double cancellation can't happen.
- Allowing partial cancellation (for example, cancelling 2 of 5 tickets).
- Deleting an event's bookings when the event is deleted.
- Keeping category as free text, and using one form component for both create and edit.
- Keeping the event code in the admin endpoint paths, and placing booking and cancellation on the event page.
- Calling axios directly in each page instead of using a shared API helper.

### Where the AI was wrong

- It referred to an export,import and a stylesheet which didn't exist. I checked each file and corrected the imports.
- It invented a fixed list of event categories. I replaced it with a free-text field.
- It first wrote whole-booking cancellation. I asked for partial cancellation, and it was rewritten.
- Its first logout confirmation used the browser's `window.confirm`. I asked for a custom popup instead.

Every AI-generated file was read, changed where needed, and tested before I committed it.
