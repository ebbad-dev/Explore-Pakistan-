# Explore Pakistan

A full-stack travel discovery and trip-planning platform for Pakistan: a React
single-page frontend backed by a Node.js/Express REST API and MongoDB. Visitors
can explore destinations and tour packages, build and save multi-day trip
itineraries, write and read destination reviews, submit tour booking inquiries,
and plan a trip conversationally with a database-grounded AI travel concierge.
Signed-in accounts, trips, favourites, reviews and bookings are persisted
server-side — nothing account-related lives only in the browser.

## Key features

- **Destination and package catalogue** — browse, filter and search real
  destination and tour-package data served from MongoDB (`/api/v1/destinations`,
  `/api/v1/packages`).
- **Accounts and authentication** — session-cookie-based registration, login,
  email verification, password reset/change, and profile management
  (`server/src/modules/auth`, `users`).
- **Trip planner** — create, edit, duplicate and delete day-by-day itineraries
  tied to a signed-in account, with a one-time import for a guest's locally
  saved trips (`server/src/modules/trips`).
- **Favourites** — save/unsave destinations to a signed-in account
  (`server/src/modules/favorites`).
- **Destination reviews** — submit, edit and delete reviews, with admin
  moderation (approve/reject with a reason) before a review is public
  (`server/src/modules/reviews`).
- **Booking inquiries** — submit a tour inquiry for a package, track its status,
  and cancel it; admins manage the full inquiry lifecycle
  (`server/src/modules/booking-requests`).
- **Notifications** — in-app notifications for review-moderation outcomes and
  booking-inquiry updates (`server/src/modules/notifications`).
- **Admin dashboard** — manage destinations, packages, stories, users, reviews,
  booking inquiries and image uploads, plus dashboard statistics and audit logs
  (`server/src/modules/admin`, `src/admin/`).
- **AI travel concierge** — a conversational assistant (Groq-hosted
  `openai/gpt-oss-120b`) that answers using real, database-grounded tools
  (destination/package search, budget calculation, structured itinerary
  generation) rather than inventing information, with bounded conversation
  memory and no server-side chat persistence (`server/src/modules/concierge`).

## Technology stack

### Frontend

- React 18 + Vite 6, `react-router-dom` v7 for client-side routing
- Bootstrap 5 and custom CSS (`src/style.css`) for layout/styling
- `three` (WebGL) for the scroll-driven 3D Indus journey on the landing page
- `gsap` ScrollTrigger + `lenis` smooth scroll for scroll storytelling
- `framer-motion` for motion/transitions, `lucide-react` for icons
- Vitest + React Testing Library for component/integration tests

### Backend

- Node.js + Express 4, MongoDB via Mongoose 9
- `express-session` with a MongoDB-backed store (`connect-mongo`) for
  authentication state; `argon2` for password hashing
- `csrf-csrf` (double-submit cookie) for CSRF protection on every mutating
  route; `helmet`, `cors` and `express-rate-limit` for baseline hardening
- `zod` for request validation throughout
- `cloudinary` (optional) for admin-uploaded images; `resend` (optional) for
  transactional email (verification, password reset, notifications)
- `groq-sdk` (optional) for the AI concierge's language model calls
- Vitest + Supertest + `mongodb-memory-server` for backend tests

## Architecture and project structure

This is a two-part application in one repository: a Vite-built React frontend
at the repository root, and an independent Express API under `server/`. They
are deployed and run separately — the frontend talks to the backend only over
HTTP (`VITE_API_BASE_URL`), never by importing its code.

```text
.
├── index.html                # Vite entry HTML
├── src/                      # FRONTEND (React + Vite)
│   ├── main.jsx              # App shell, router (<Routes>), and the page components
│   ├── style.css             # Design system: tokens, layout, motion
│   ├── admin/                # Admin dashboard, lazy-loaded at /admin/*
│   │   ├── AdminApp.jsx      #   admin router
│   │   ├── layouts/ pages/   #   sidebar layout + one page per resource
│   │   └── components/ context/ hooks/
│   ├── components/           # Landing 3D scene (indus*.js), agent film, map atlas
│   ├── services/api/         # The ONLY code that calls the backend: client.js
│   │                         #   (fetch + CSRF + cookies) and one module per resource
│   ├── data/                 # Static reference data (taxonomy, stations, border)
│   ├── hooks/ utils/         # Shared hooks; pure formatting/domain helpers
│   └── *.test.jsx            # Frontend tests (Vitest + Testing Library)
├── public/                   # Static assets: images, fonts, terrain data
├── server/                   # BACKEND (Node.js + Express + MongoDB)
│   ├── src/
│   │   ├── server.js         # Entry point: connect MongoDB, seed demo accounts, listen
│   │   ├── app.js            # Express app: middleware chain + /api/v1 routers
│   │   ├── config/env.js     # Environment loading and validation
│   │   ├── middleware/       # requestId, session, auth, csrf, validate,
│   │   │                     #   notFound, errorHandler
│   │   ├── modules/<name>/   # One folder per resource:
│   │   │                     #   <name>.routes.js      Express Router (URL → middleware → controller)
│   │   │                     #   <name>.controller.js  request handlers (business logic)
│   │   │                     #   <name>.model.js       Mongoose schema (MongoDB collection)
│   │   │                     #   <name>.validation.js  Zod schemas for body/query/params
│   │   ├── services/         # Provider adapters: email (Resend), payments
│   │   │                     #   (Safepay/PayFast), images (Cloudinary), AI (Groq), PDF
│   │   ├── utils/            # Response envelope, helpers
│   │   └── scripts/          # CLI: seed data, create admin, demo accounts
│   └── tests/                # Backend tests (Vitest + Supertest + in-memory MongoDB)
├── e2e/                      # Playwright end-to-end tests
├── scripts/terrain/          # Python scripts that baked the 3D terrain assets
├── docs/                     # Reference docs (API, schema, auth, security, deploy)
├── vercel.json               # Frontend hosting: build + /api proxy to the backend
├── render.yaml               # Backend hosting blueprint (Render)
├── netlify.toml              # Alternative frontend host config
└── docker-compose.yml        # Local MongoDB for development
```

**Request flow.** A page calls a function in `src/services/api/<name>.js` →
`client.js` sends `fetch('/api/v1/...')` with the session cookie and CSRF
header → on the live site Vercel proxies `/api/*` to the Render backend →
Express runs `requestId → helmet → cors → json → cookies → session → rate
limit` → the module's router runs `authenticate` / `authorize('admin')`,
`doubleCsrfProtection` and `validate(zodSchema)` → the controller queries
MongoDB through the Mongoose model → a `{ success, message, data }` JSON
envelope comes back. Errors fall through to `notFound` and `errorHandler`.

## Live deployment

| Part | Host | URL |
| --- | --- | --- |
| Frontend | Vercel | <https://explore-pakistan-staging.vercel.app> |
| Backend API | Render (branch `cloud-staging`) | <https://explore-pakistan-api-staging.onrender.com/api/v1> |
| Database | MongoDB (hosted) | connection string set as `MONGODB_URI` on Render |
| Images | Cloudinary | (catalogue in `src/data/cloudinary-catalogue.json`) |

Demo accounts (public by design, restored on each backend start while
`DEMO_ACCOUNTS` is on): traveller `demo@explorepakistan.example` /
`DemoTraveller2026`, admin `admin@explorepakistan.example` / `DemoAdmin2026`.

Each backend module under `server/src/modules/<name>/` follows the same
shape: a Mongoose model, Zod validation schemas, a controller, and an Express
router — mounted in `app.js` under `/api/v1/<name>`. The frontend's
`src/services/api/<name>.js` files are the only place that know the backend's
request/response shapes; the rest of the UI reads a stable, frontend-side data
shape regardless of where it came from.

## Local development setup

### Prerequisites

- Node.js 20.19.0 or newer (required by `mongoose` 9 / the underlying
  `mongodb` driver 7.x — see `server/package.json`'s `engines` field)
- A MongoDB instance reachable via a connection string (the included
  `docker-compose.yml` runs one locally)

### 1. Start MongoDB

```bash
docker compose up -d
```

This starts a local `mongod` (image `mongo:8`) on `127.0.0.1:27017`, with data
persisted in a named Docker volume. Alternatively, point `MONGODB_URI` at any
MongoDB instance, including a MongoDB Atlas cluster.

### 2. Configure and run the backend

```bash
cd server
cp .env.example .env     # fill in at least SESSION_SECRET and MONGODB_URI
npm install
npm run dev               # http://localhost:4000, restarts on file changes
```

Optionally seed the database with the project's real destination/package
catalogue, and create an admin account:

```bash
node src/scripts/seed.js          # requires MONGODB_URI
node src/scripts/createAdmin.js   # interactive CLI, requires MONGODB_URI
```

### 3. Configure and run the frontend

```bash
cp .env.example .env.local   # optional — defaults work for local dev against
                              #   the backend above
npm install
npm run dev                  # http://localhost:5173
```

The frontend defaults to calling the backend at `http://localhost:4000/api/v1`
(see `VITE_API_BASE_URL` below) and expects the backend's `FRONTEND_ORIGINS`
to include `http://localhost:5173` (the backend's `.env.example` already sets
this as its default).

## Environment variables

### Frontend (`.env.example` → `.env.local`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | No | Backend API base URL. Defaults to `http://localhost:4000/api/v1`. |
| `VITE_GOOGLE_MAPS_API_KEY` | No | Enables the interactive Google Map on destination/map pages. Without it, the site falls back to a destination list with external "Open in Google Maps" links. |
| `VITE_GOOGLE_MAPS_MAP_ID` | No | Opts the map into Cloud-configured vector styling via a Map ID. Not set here — the map already renders as a vector map and supports 2D/3D/terrain/base-map-type/overlay controls without one; legacy JSON styling is applied automatically as a fallback only if Google ever serves a raster map instead. |
| `VITE_CONTACT_EMAIL` | No | Overrides the Contact page's recipient address. |

A browser-exposed Maps key must be restricted (HTTP referrer + API
restriction) in Google Cloud Console — see the comments in `.env.example`.

### Backend (`server/.env.example` → `server/.env`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `SESSION_SECRET` | **Yes** | Signs session cookies. The server refuses to start without it. |
| `MONGODB_URI` | No* | MongoDB connection string. Without it, the API starts in a degraded mode: `/health/live` works, `/health/ready` reports the database down, and every data route returns `503`. |
| `PORT` | No | Defaults to `4000`. |
| `NODE_ENV` | No | `development` / `production` / `test`. |
| `FRONTEND_ORIGINS` | No | Comma-separated list of exact origins allowed to call the API with credentials. Defaults to `http://localhost:5173`. |
| `APP_PUBLIC_URL`, `API_PUBLIC_URL` | No | Used to build links in emails (verification, password reset). |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Enables admin image uploads. All three must be set together, or upload returns `503`; manually-pasted image URLs still work without them. |
| `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM` | No | Enables transactional email (Resend) for verification/reset/notification emails. Both must be set together. |
| `GROQ_API_KEY` | No | Enables the AI concierge. Without it, `POST /api/v1/concierge/chat` returns `503`; the rest of the API is unaffected. |
| `GROQ_MODEL` | No | Defaults to `openai/gpt-oss-120b` (Groq's free-tier model used by this project). |
| `GROQ_TIMEOUT_MS` | No | Defaults to `30000`. |

\* Technically optional at startup, but required for almost all functionality.

Every optional integration (email, image uploads, AI concierge) is designed to
degrade gracefully when unconfigured — the rest of the application keeps
working. Never commit a real `.env` or `.env.local` file; both are
git-ignored.

## Core functionality

### Authentication and accounts

Registration, login and logout use a server-managed, httpOnly session cookie
(`express-session` + `connect-mongo`) — not a token stored in `localStorage`.
Passwords are hashed with Argon2. Email verification and password-reset flows
send a link (via Resend, if configured) and are rate-limited. Every
state-changing request additionally requires a CSRF token obtained from
`GET /api/v1/auth/csrf-token`.

### Admin

A `role: 'admin'` account (created via `server/src/scripts/createAdmin.js` —
there is no public endpoint that grants admin) gets access to `/admin` on the
frontend: destination/package/story content management, user management,
booking-inquiry and review moderation, image uploads, dashboard statistics,
and an audit log of admin actions.

### Trip planning

A signed-in user's trips (name, start city/date, group size, budget, day-by-day
stops referencing real destinations, and a cost breakdown) are stored in
MongoDB and available from any device. A guest's locally-saved trips can be
imported once after signing in, matched idempotently so re-running the import
never duplicates a trip.

### Reviews

A signed-in user can leave one review per destination (rating + text), edit or
delete their own, and see their review history. A review is not publicly
visible until an admin approves it; a rejected review's author sees the
rejection reason.

### Booking inquiries

Submitting a tour package inquiry creates a trackable request (status:
pending → confirmed/rejected/cancelled, etc.) tied to the signed-in account.
This is always an inquiry for a human to review — the application never
performs an automatic booking or payment.

### AI travel concierge

`POST /api/v1/concierge/chat` is a guest-accessible (but CSRF-protected and
rate-limited) endpoint backed by Groq's free-tier `openai/gpt-oss-120b` model.
The model can call a small set of backend-controlled, read-only tools —
destination search/details, package search/details, budget calculation, and
structured itinerary generation — each validated with Zod before and after
execution; it never has direct database access, cannot invent catalogue data,
and cannot trigger a trip save, booking, or any other mutation. Conversation
context is bounded (recent turns only, backend-enforced size limits) and never
persisted server-side. A structured, schema-validated itinerary — shaped to
match the trip planner's own data model — is returned alongside the assistant's
reply when one was generated, so the frontend never has to parse one out of
free text. See `docs/PHASE_10_AUDIT.md` onward for the full design history.

## API overview

All backend routes are mounted under `/api/v1`. Responses use a consistent
envelope (`{ success, message, data }` or `{ success: false, message, errors }`).

| Resource | Base path | Notes |
| --- | --- | --- |
| Health | `/health` | `GET /live`, `GET /ready` (checks the database connection) |
| Destinations | `/destinations` | Public read-only list/detail/featured |
| Packages | `/packages` | Public read-only list/detail |
| Stories | `/stories` | Public read-only list/detail |
| Auth | `/auth` | Register, login, logout, `/me`, email verification, password reset/change, CSRF token |
| Users | `/users` | Own profile (`/me`); admin-only user listing |
| Trips | `/trips` | Full CRUD + duplicate + guest-import, scoped to the signed-in account |
| Favorites | `/favorites` | List/add/remove, scoped to the signed-in account |
| Reviews | `/reviews` | Public destination reviews; authenticated submit/edit/delete/own-list |
| Booking requests | `/booking-requests` | Authenticated create/list/get/cancel |
| Notifications | `/notifications` | Authenticated list/mark-read |
| Concierge | `/concierge/chat` | Guest-accessible AI chat endpoint |
| Admin | `/admin/*` | Admin-only: destinations, packages, stories, users, images, booking requests, reviews, audit logs, dashboard stats |

Authenticated routes require the session cookie (set by login); mutating
routes additionally require a CSRF token header obtained from
`GET /api/v1/auth/csrf-token`.

## Testing

```bash
# Backend (from server/)
npm test                 # vitest run

# Frontend (from the repository root)
npm test                 # vitest run
```

The backend suite (54 test files) runs against a real, in-memory MongoDB
(`mongodb-memory-server`) and exercises the full HTTP layer with Supertest —
no external services or real API keys are required; AI-provider and
email/image-provider calls are mocked. The frontend suite (27 test files) uses
Vitest + React Testing Library against the real app shell, with the backend
API mocked at the adapter level.

If the default test runner is unstable in a given environment (an existing,
unrelated worker-pool issue in some sandboxes), run with:

```bash
npx vitest run --pool=threads --no-file-parallelism
```

## Production build

```bash
npm run build      # frontend: outputs static assets to dist/
npm run preview    # serve the production build locally for a smoke test
```

The backend has no build step — run it directly with `node src/server.js`
(or `npm start` from `server/`) against a production `MONGODB_URI` and the
rest of its environment variables.

## Deployment

The frontend and backend are deployed independently.

### Frontend deployment

A static single-page app; `netlify.toml` is configured for
Netlify (`npm run build`, publish `dist/`, SPA redirect to `index.html`,
baseline security headers). Any static host that can serve `dist/` and rewrite
every path to `index.html` will work. Set `VITE_API_BASE_URL` (and
`VITE_GOOGLE_MAPS_API_KEY`, if used) as build-time environment variables on
the host — a Vite env var is baked into the build, so it must be set *before*
`npm run build` runs on the host, not only in a local `.env.local`.

### Backend deployment

Any Node.js host that can run `node src/server.js` and reach a
MongoDB instance. At minimum, configure `SESSION_SECRET`, `MONGODB_URI`, and
`FRONTEND_ORIGINS` (set to the deployed frontend's exact origin, so
credentialed cross-origin requests and CORS succeed). `NODE_ENV=production`
enables the production-only cookie/security behavior in session and CSRF
middleware. The optional integrations (Cloudinary, Resend, Groq) can be added
later without redeploying the rest of the application.

## Documentation

`docs/` holds the reference documentation:

- `API_DOCUMENTATION.md` — every endpoint, request and response
- `DATABASE_SCHEMA.md` — collections, fields and indexes
- `AUTHENTICATION.md`, `GOOGLE_OAUTH.md`, `SECURITY.md` — sessions, CSRF, OAuth, hardening
- `ADMIN_DASHBOARD.md`, `BOOKING_REQUESTS.md`, `TRIPS_AND_FAVORITES.md`,
  `REVIEWS.md`, `NOTIFICATIONS.md`, `BACKEND_STORIES_AND_EMAIL.md`,
  `ENQUIRY_PDF_SUMMARIES.md` — feature references
- `DEPLOYMENT.md`, `CLOUD_STAGING_RUNBOOK.md` — hosting and release steps
